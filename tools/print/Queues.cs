using Microsoft.Win32;
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.ServiceProcess;
using System.Text;
using System.Text.RegularExpressions;

// Shared by the read-only checker and the app. No device is opened for
// printing during discovery. Only installed queues and existing connections.
internal sealed class PrinterProblem : Exception {
    internal readonly string Code;
    internal PrinterProblem(string code) { Code=code; }
}

internal sealed class QueueInfo {
    internal string Id, Name, Driver, Status, Connection, Maker;
    internal bool Blocked;
    internal int? Paper;

    internal string Error {
        get {
            if (Status=="paper") return "PAPER";
            if (Status=="offline") return "OFFLINE";
            return Status=="ready"?null:"DRIVER";
        }
    }

    internal static bool Unsafe(string name,string driver,string port,string monitor,int attributes) {
        // Fax, redirected terminal queues, file/interactive ports, pools and
        // virtual printers are unsafe even when renamed to a thermal model.
        if ((attributes & (0x4000|0x8000))!=0 || String.IsNullOrWhiteSpace(name) ||
            String.IsNullOrWhiteSpace(driver) || String.IsNullOrWhiteSpace(port) ||
            port.Contains(",") || port.Contains("/") || port.Contains("%")) return true;
        bool networkShare=(attributes&16)!=0 && Regex.IsMatch(port,@"^\\\\[^\\]+\\[^\\]+$");
        if (port.Contains("\\") && !networkShare) return true;
        string all=Regex.Replace((name+" "+driver+" "+port+" "+monitor).Normalize(NormalizationForm.FormKC),
                                 @"[\s\p{Cf}_-]+","").ToUpperInvariant();
        if (Regex.IsMatch(all,"PDF|XPS|FAX|ONENOTE|PORTPROMPT|PRINTTOFILE|FILE:|PROMPT:|VIRTUAL|DOCUMENTWRITER|IMAG(E|ING)WRITER|JOURNALWRITER")) return true;
        if (Regex.IsMatch(port.Trim(),@"^(?:FILE|NUL|PROMPT|PORTPROMPT|PRN):?$|\.(?:prn|txt|ps)$",RegexOptions.IgnoreCase)) return true;
        // A Windows Local Port can silently be an arbitrary file.
        return !networkShare && String.Equals(monitor,"Local Port",StringComparison.OrdinalIgnoreCase) &&
            !Regex.IsMatch(port,@"^(?:LPT|COM)\d+:?$",RegexOptions.IgnoreCase);
    }

    internal static string ReadStatus(int status,int attributes) {
        if ((status & (8|16|32|64))!=0) return "paper"; // jam, out, manual feed, paper problem
        if ((status & (128|4096))!=0 || (attributes & 0x400)!=0) return "offline";
        if ((status & 0x7C1807)!=0) return "error"; // paused, error, deleting, bin, toner, intervention, door...
        if ((status & 0x800000)!=0) return "unknown";
        return "ready";
    }

    internal static int? Roll(int tenthMm) {
        if (tenthMm>=560 && tenthMm<=600) return 58;
        if (tenthMm>=760 && tenthMm<=820) return 80;
        return null;
    }
}

internal sealed class Queues {
    [StructLayout(LayoutKind.Sequential)] struct PrinterInfo2 {
        public IntPtr Server, Name, Share, Port, Driver, Comment, Location, Mode, Separator, Processor, DataType, Parameters, Security;
        public int Attributes, Priority, DefaultPriority, Start, Until, Status, Jobs, Ppm;
    }
    [StructLayout(LayoutKind.Sequential)] struct DriverInfo6 {
        public int Model;
        public IntPtr Name, Environment, Path, Data, Config, Help, Dependencies, Monitor, DefaultType, OldNames;
        public int FileTimeLow, FileTimeHigh;
        public long Version;
        public IntPtr Manufacturer, OemUrl, Hardware, Provider;
    }
    [StructLayout(LayoutKind.Sequential)] struct PortInfo2 {
        public IntPtr Name, Monitor, Description;
        public int Type, Reserved;
    }

    [DllImport("winspool.drv",SetLastError=true)]
    static extern bool EnumPrintersW(int flags,IntPtr name,int level,IntPtr data,int size,out int needed,out int count);
    [DllImport("winspool.drv",SetLastError=true)]
    static extern bool EnumPrinterDriversW(IntPtr server,IntPtr env,int level,IntPtr data,int size,out int needed,out int count);
    [DllImport("winspool.drv",SetLastError=true)]
    static extern bool EnumPortsW(IntPtr server,int level,IntPtr data,int size,out int needed,out int count);
    [DllImport("winspool.drv",SetLastError=true)]
    static extern bool GetPrinterW(IntPtr handle,int level,IntPtr data,int size,out int needed);

    internal delegate bool Read(IntPtr data,int size,out int needed,out int count);
    internal static void Each<T>(Read read,Action<T> visit) where T:struct {
        int n,count;
        if (read(IntPtr.Zero,0,out n,out count)) return;
        if (Marshal.GetLastWin32Error()!=122 || n<=0 || n>16*1024*1024) throw new PrinterProblem("SPOOLER");
        IntPtr data=Marshal.AllocHGlobal(n);
        try {
            int needed,stride=Marshal.SizeOf(typeof(T));
            if (!read(data,n,out needed,out count) || count<0 || count>n/stride) throw new PrinterProblem("SPOOLER");
            for (int i=0;i<count;i++) visit((T)Marshal.PtrToStructure(IntPtr.Add(data,i*stride),typeof(T)));
        } finally { Marshal.FreeHGlobal(data); }
    }

    static string Text(IntPtr ptr) { return Marshal.PtrToStringUni(ptr)??""; }
    readonly Dictionary<string,string> monitors=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
    readonly Dictionary<string,string> versions=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
    readonly Dictionary<string,string> brands=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);

    internal static string Spooler() {
        try {
            using (var service=new ServiceController("Spooler")) {
                return service.Status==ServiceControllerStatus.Running?"running":"stopped";
            }
        } catch { return "unknown"; } // Some accounts can use the spooler but cannot query SCM.
    }

    internal Queues() {
        if (Spooler()=="stopped") throw new PrinterProblem("SPOOLER");
        try {
            Each<PortInfo2>(delegate(IntPtr p,int n,out int size,out int count) {
                return EnumPortsW(IntPtr.Zero,2,p,n,out size,out count);
            },port=>monitors[Text(port.Name)]=Text(port.Monitor));
        } catch (PrinterProblem) { /* Missing monitor metadata is allowed for shared queues. */ }
        try {
            Each<DriverInfo6>(delegate(IntPtr p,int n,out int size,out int count) {
                return EnumPrinterDriversW(IntPtr.Zero,IntPtr.Zero,6,p,n,out size,out count);
            },driver=>{
                string name=Text(driver.Name);
                versions[name]=driver.Version.ToString("x")+"-"+driver.FileTimeHigh.ToString("x")+"-"+driver.FileTimeLow.ToString("x");
                brands[name]=Text(driver.Manufacturer);
            });
        } catch (PrinterProblem) { /* Retain driver name + DEVMODE version below. */ }
    }

    static string Fingerprint(params string[] fields) {
        string machine=Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Cryptography","MachineGuid",null) as string;
        if (String.IsNullOrWhiteSpace(machine)) throw new PrinterProblem("DEVICE");
        string value=machine+'\0'+Environment.MachineName+'\0'+String.Join("\0",fields);
        using (var hash=SHA256.Create()) {
            return BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(value))).Replace("-","").ToLowerInvariant();
        }
    }

    QueueInfo Describe(PrinterInfo2 info) {
        string name=Text(info.Name),driver=Text(info.Driver),port=Text(info.Port),monitor,version,maker;
        monitors.TryGetValue(port,out monitor);
        versions.TryGetValue(driver,out version);
        brands.TryGetValue(driver,out maker);
        int? roll=null;
        // DEVMODEW fields up to dmPaperWidth are fixed-width on x86 and x64.
        if (info.Mode!=IntPtr.Zero && Marshal.ReadInt16(info.Mode,68)>=84) {
            version+="-"+Marshal.ReadInt16(info.Mode,66).ToString("x");
            if ((Marshal.ReadInt32(info.Mode,72)&8)!=0) roll=QueueInfo.Roll(Marshal.ReadInt16(info.Mode,82));
        }
        string connection=Regex.IsMatch(port,"^USB",RegexOptions.IgnoreCase)?"USB":
            Regex.IsMatch(port,"^(BTH|BT|COM)",RegexOptions.IgnoreCase)?"Bluetooth / COM":
            Regex.IsMatch(port+" "+monitor,"TCP|WSD|^IP_|^IPP",RegexOptions.IgnoreCase) || (info.Attributes&16)!=0?"LAN / Wi-Fi":"Khác";
        return new QueueInfo {
            Id=Fingerprint(name,driver,version,port,monitor), Name=name, Driver=driver, Maker=maker, Connection=connection,
            Blocked=Text(info.Separator)!="" || QueueInfo.Unsafe(name,driver,port,monitor,info.Attributes),
            Status=QueueInfo.ReadStatus(info.Status,info.Attributes), Paper=roll
        };
    }

    internal List<QueueInfo> List() {
        var list=new List<QueueInfo>();
        Each<PrinterInfo2>(delegate(IntPtr p,int n,out int size,out int count) {
            return EnumPrintersW(2|4,IntPtr.Zero,2,p,n,out size,out count);
        },info=>list.Add(Describe(info)));
        return list;
    }

    internal QueueInfo Verify(IntPtr handle,string id) {
        QueueInfo queue=null;
        Each<PrinterInfo2>(delegate(IntPtr p,int n,out int size,out int count) {
            count=1;
            return GetPrinterW(handle,2,p,n,out size);
        },info=>queue=Describe(info));
        if (queue==null || queue.Blocked || queue.Id!=id) throw new PrinterProblem("DEVICE");
        return queue;
    }
}

using System;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

[DataContract]
internal sealed class Row {
    [DataMember(Name="kind",IsRequired=true)] internal string Kind { get; set; }
    [DataMember(Name="text",IsRequired=true)] internal string Text { get; set; }
    [DataMember(Name="right")] internal string Right { get; set; }
}

[DataContract]
internal sealed class Request {
    [DataMember(Name="id")] internal string Id { get; set; }
    [DataMember(Name="attempt")] internal string Attempt { get; set; }
    [DataMember(Name="jobId")] internal int JobId { get; set; }
    [DataMember(Name="paper")] internal int Paper { get; set; }
    [DataMember(Name="rows")] internal Row[] Rows { get; set; }

    internal string Document { get { return "BILL-"+Attempt; } }

    static string Clean(string text,int maximum) {
        if (text==null || text.Length>maximum || Regex.IsMatch(text,@"[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]"))
            throw new PrinterProblem("DRIVER");
        return text.Normalize(NormalizationForm.FormC);
    }

    internal static Request Read(string mode) {
        const int limit=256*1024;
        using (var input=Console.OpenStandardInput())
        using (var json=new MemoryStream()) {
            byte[] bytes=new byte[4096];
            int n;
            while ((n=input.Read(bytes,0,bytes.Length))>0) {
                if (json.Length+n>limit) throw new PrinterProblem("HELPER");
                json.Write(bytes,0,n);
            }
            json.Position=0;
            var request=(Request)new DataContractJsonSerializer(typeof(Request)).ReadObject(json);
            if (mode!="render") {
                Guid attempt;
                if (!Regex.IsMatch(request.Id??"",@"\A[a-f0-9]{64}\z") ||
                    !Guid.TryParseExact(request.Attempt,"D",out attempt) || request.JobId<0) throw new PrinterProblem("DEVICE");
                request.Attempt=attempt.ToString("D");
            }
            if (mode!="inspect") {
                if ((request.Paper!=58 && request.Paper!=80) || request.Rows==null ||
                    request.Rows.Length<1 || request.Rows.Length>2048 || request.JobId!=0) throw new PrinterProblem("DRIVER");
                foreach (var row in request.Rows) {
                    if (!Regex.IsMatch(row.Kind??"",@"\A(title|center|strong|text|total|pair|rule|edge)\z")) throw new PrinterProblem("DRIVER");
                    row.Text=Clean(row.Text,1024);
                    if (row.Kind=="pair" || row.Kind=="total") {
                        row.Right=Clean(row.Right,96);
                        if (row.Right.Length==0) throw new PrinterProblem("DRIVER");
                    } else if (row.Right!=null) throw new PrinterProblem("DRIVER");
                }
            }
            return request;
        }
    }
}

internal static class Program {
    [DllImport("winspool.drv",CharSet=CharSet.Unicode,ExactSpelling=true)]
    static extern bool OpenPrinterW(string name,out IntPtr handle,IntPtr defaults);
    [DllImport("winspool.drv")] static extern bool ClosePrinter(IntPtr handle);
    [DllImport("winspool.drv",SetLastError=true)]
    static extern bool EnumJobsW(IntPtr handle,int first,int limit,int level,IntPtr data,int size,out int needed,out int count);
    [DllImport("winspool.drv",SetLastError=true)]
    static extern bool GetJobW(IntPtr handle,int id,int level,IntPtr data,int size,out int needed);
    [StructLayout(LayoutKind.Sequential)] struct JobInfo1 {
        public int Id;
        public IntPtr Printer, Machine, Owner, Document, Type, StatusText;
        public int Status, Priority, Position, Pages, PagesPrinted;
        public short Year, Month, DayOfWeek, Day, Hour, Minute, Second, Milliseconds;
    }

    internal static object Match(Request request,QueueInfo queue,int id,string document,int status) {
        // An id may have been reused. Never return the owner, document name,
        // queue contents or raw driver status, even for the matching job.
        if (id<=0 || (request.JobId!=0 && id!=request.JobId) || document!=request.Document) return null;
        string code=(status&64)!=0?"PAPER":(status&32)!=0?"OFFLINE":
            (status&(1|2|4|256|512|1024))!=0?"DRIVER":queue.Error;
        return new {state="sent",jobId=id,code};
    }

    static object Existing(IntPtr handle,Request request,QueueInfo queue) {
        object found=null;
        Queues.Each<JobInfo1>(delegate(IntPtr data,int n,out int needed,out int count) {
            if (request.JobId==0) return EnumJobsW(handle,0,-1,1,data,n,out needed,out count);
            count=1;
            return GetJobW(handle,request.JobId,1,data,n,out needed);
        },job=>{
            if (found==null) found=Match(request,queue,job.Id,Marshal.PtrToStringUni(job.Document),job.Status);
        });
        return found;
    }

    static object Process(Request request,bool inspect) {
        var inventory=new Queues();
        var target=inventory.List().SingleOrDefault(q=>q.Id==request.Id && !q.Blocked);
        if (target==null) throw new PrinterProblem("DEVICE");
        IntPtr handle;
        if (!OpenPrinterW(target.Name,out handle,IntPtr.Zero)) throw new PrinterProblem("DEVICE");
        try {
            var queue=inventory.Verify(handle,request.Id);
            var previous=Existing(handle,request,queue);
            if (inspect || previous!=null) return previous??new object();
            if (queue.Error!=null) throw new PrinterProblem(queue.Error);
            return Printer.Send(handle,queue,request);
        } finally { ClosePrinter(handle); }
    }

    static object Send(Request request) {
        // Also serialize different application instances/databases on this PC.
        using (var mutex=new Mutex(false,@"Global\ShopBill-"+request.Id)) {
            try { if (!mutex.WaitOne(0)) throw new PrinterProblem("BUSY"); }
            catch (AbandonedMutexException) {
                mutex.ReleaseMutex();
                throw new PrinterProblem("BUSY");
            }
            try { return Process(request,false); }
            finally { mutex.ReleaseMutex(); }
        }
    }

    internal static void Write(object record) {
        Console.WriteLine(new JavaScriptSerializer().Serialize(record));
        Console.Out.Flush();
    }

    static string Display(string text) {
        string value=Regex.Replace(text,@"[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]"," ");
        return Regex.Replace(value,@"^\\\\[^\\]+\\|(?:\d{1,3}\.){3}\d{1,3}|[\da-fA-F]*:[\da-fA-F:]*:[\da-fA-F:]*","…");
    }

    internal static int Main(string[] args) {
        Console.OutputEncoding=new UTF8Encoding(false);
        string mode=args.Length==1?args[0]:"";
        try {
            switch (mode) {
                case "version": Write(new {protocol=1}); break;
                case "list":
                    Write(new {devices=new Queues().List().Select(q=>new {
                        id=q.Id,name=Display(q.Name),driver=Display(q.Driver),status=q.Status,blocked=q.Blocked,paper=q.Paper
                    }).ToArray()});
                    break;
                case "send": Write(Send(Request.Read(mode))); break;
                case "inspect": Write(Process(Request.Read(mode),true)); break;
                case "render": Layout.Sample(Request.Read(mode)); break;
                default: return 2;
            }
        } catch (Exception error) {
            if (mode=="render") return 1;
            var issue=error as PrinterProblem;
            string code=issue==null?"HELPER":issue.Code;
            if (Printer.Started) Write(new {state="unknown",jobId=Printer.JobId,code="DRIVER"});
            else {
                bool retry=code=="SPOOLER" || code=="PAPER" || code=="OFFLINE" || code=="BUSY";
                Write(new {state=retry?"retry":"review",code});
            }
        }
        return 0;
    }
}

using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

internal static partial class Printer {
    // Set before crossing the delivery boundary, including a failed StartDoc.
    internal static bool Started { get; private set; }
    internal static int? JobId { get; private set; }

    [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] struct DocInfo {
        public int Size;
        public string Title, Output, DataType;
        public int Flags;
    }
    [StructLayout(LayoutKind.Sequential)] struct BitmapHeader {
        public int Size, Width, Height;
        public short Planes, Bits;
        public int Compression, ImageSize, XResolution, YResolution, Colors, Important;
    }
    static void Require(bool ok) { if (!ok) throw new PrinterProblem("DRIVER"); }

    // Modify a private DEVMODEW (including driver-specific bytes) for this DC
    // only. DM_OUT_BUFFER and DM_IN_BUFFER never request a properties dialog.
    sealed class Driver {
        readonly IntPtr printer;
        readonly string name;
        readonly int paper;
        readonly byte[] defaults;

        internal Driver(IntPtr handle,string queue,int paperMm) {
            printer=handle;
            name=queue;
            paper=paperMm;
            int n=DocumentPropertiesW(IntPtr.Zero,printer,name,null,null,0);
            Require(n>=96 && n<=1024*1024);
            defaults=new byte[n];
            Require(DocumentPropertiesW(IntPtr.Zero,printer,name,defaults,null,2)==1);
            Require(BitConverter.ToUInt16(defaults,68)>=96);
        }

        internal byte[] Settings(int length) {
            Require(length>0 && length<=32767);
            byte[] mode=(byte[])defaults.Clone(),output=new byte[defaults.Length];
            const int orientation=1,paperSize=2,paperLength=4,paperWidth=8,scale=16,copies=256,duplex=4096,formName=65536;
            int flags=BitConverter.ToInt32(mode,72);
            flags=(flags&~(paperSize|formName))|orientation|paperLength|paperWidth|scale|copies;
            Buffer.BlockCopy(BitConverter.GetBytes(flags),0,mode,72,4);
            // Offsets in the documented, fixed-size Unicode DEVMODEW prefix.
            Put(mode,76,1);      // portrait
            Put(mode,78,0);      // use explicit dimensions, not DMPAPER_A4
            Put(mode,80,length);
            Put(mode,82,paper*10);
            Put(mode,84,100);    // no driver scaling
            Put(mode,86,1);      // exactly one copy
            Put(mode,94,1);      // simplex
            Require(DocumentPropertiesW(IntPtr.Zero,printer,name,output,mode,2|8)==1);
            flags=BitConverter.ToInt32(output,72);
            Require(BitConverter.ToUInt16(output,68)>=96 && BitConverter.ToInt16(output,86)<=1);
            Require((flags&copies)==0 || BitConverter.ToInt16(output,86)==1);
            Require((flags&orientation)==0 || BitConverter.ToInt16(output,76)==1);
            Require((flags&duplex)==0 || BitConverter.ToInt16(output,94)==1);
            Require((flags&scale)==0 || BitConverter.ToInt16(output,84)==100);
            return output;
        }

        static void Put(byte[] bytes,int at,int value) {
            Buffer.BlockCopy(BitConverter.GetBytes(checked((short)value)),0,bytes,at,2);
        }

        internal IntPtr Open(byte[] mode) {
            IntPtr dc=CreateDCW("WINSPOOL",name,null,mode);
            Require(dc!=IntPtr.Zero);
            return dc;
        }
        internal Caps Probe(byte[] mode) {
            IntPtr dc=Open(mode);
            try { return new Caps(dc,paper); }
            finally { Require(DeleteDC(dc)); }
        }
    }

    sealed class Caps {
        internal readonly int Width, Height, Dpi, YDpi, Margins;
        internal Caps(IntPtr dc,int paper) {
            Width=GetDeviceCaps(dc,8); // HORZRES and VERTRES are printable pixels
            Height=GetDeviceCaps(dc,10);
            Dpi=GetDeviceCaps(dc,88);
            YDpi=GetDeviceCaps(dc,90);
            int physicalWidth=GetDeviceCaps(dc,110),physicalHeight=GetDeviceCaps(dc,111);
            Require(Dpi>=100 && Dpi<=1200 && YDpi>=100 && YDpi<=1200);
            Require(Width>0 && Width<=physicalWidth && Height>0 && Height<=physicalHeight);
            // Some receipt drivers expose only the printable width (48/72 mm).
            Require(Width*25.4/Dpi>=(paper==58?40:64) && physicalWidth*25.4/Dpi<=paper+2);
            Margins=physicalHeight-Height;
            Require(Margins*25.4/YDpi<=20);
        }
        internal int DeviceHeight(int pixels) { return (int)Math.Ceiling((double)pixels*YDpi/Dpi); }
        internal bool SameGrid(Caps other) {
            return Width==other.Width && Dpi==other.Dpi && YDpi==other.YDpi;
        }
    }

    sealed class Page {
        internal byte[] Mode;
        internal int First, End, Pixels;
    }

    // Preflight every page before StartDoc. A driver that silently selects
    // A4 or ignores custom lengths is unsuitable. Never split a measured line.
    static List<Page> Plan(Layout layout,Driver driver,Caps grid) {
        var pages=new List<Page>();
        int limit=Math.Min(12000000/grid.Width,(int)(3000*grid.Dpi/25.4));
        for (int first=0;first<layout.Count;) {
            int end=layout.Fit(first,limit);
            int pixels=grid.DeviceHeight(layout.Height(first,end));
            int length=(int)Math.Ceiling((pixels+grid.Margins+2)*254.0/grid.YDpi);
            byte[] mode;
            Caps caps;
            try {
                mode=driver.Settings(length);
                caps=driver.Probe(mode);
            } catch (PrinterProblem) {
                // A driver may reject an oversized form instead of clamping it.
                // Split at a line boundary using the verified 100 mm probe.
                // This is still preflight, before the sole StartDoc call.
                int smaller=(grid.Height-3)*grid.Dpi/grid.YDpi;
                if (length<=1000 || smaller>=limit) throw;
                limit=smaller;
                continue;
            }
            Require(grid.SameGrid(caps));
            if (caps.Height<pixels) {
                int smaller=caps.Height*grid.Dpi/grid.YDpi;
                Require(smaller<limit);
                limit=smaller;
                continue;
            }
            Require((caps.Height-pixels)*25.4/grid.YDpi<=10);
            pages.Add(new Page {Mode=mode,First=first,End=end,Pixels=pixels});
            first=end;
        }
        return pages;
    }

    static void Draw(IntPtr dc,Bitmap bitmap,int destHeight) {
        var area=new Rectangle(0,0,bitmap.Width,bitmap.Height);
        var bits=bitmap.LockBits(area,ImageLockMode.ReadOnly,PixelFormat.Format24bppRgb);
        try {
            var header=new BitmapHeader {Size=Marshal.SizeOf(typeof(BitmapHeader)),Width=area.Width,
                Height=bits.Stride>0?-area.Height:area.Height,Planes=1,Bits=24};
            IntPtr top=bits.Stride>0?bits.Scan0:IntPtr.Add(bits.Scan0,bits.Stride*(area.Height-1));
            Require(SetStretchBltMode(dc,1)!=0); // BLACKONWHITE for unequal X/Y resolution
            int copied=StretchDIBits(dc,0,0,area.Width,destHeight,0,0,area.Width,area.Height,top,
                ref header,0,0x00CC0020); // DIB_RGB_COLORS, SRCCOPY
            Require(copied==area.Height || copied==destHeight);
        } finally { bitmap.UnlockBits(bits); }
    }

    internal static object Send(IntPtr handle,QueueInfo queue,Request request) {
        if (queue.Paper.HasValue && queue.Paper!=request.Paper) throw new PrinterProblem("DRIVER");
        var driver=new Driver(handle,queue.Name,request.Paper);
        var grid=driver.Probe(driver.Settings(1000));
        using (var layout=new Layout(request.Paper,grid.Width,grid.Dpi)) {
            layout.Arrange(request.Rows);
            var pages=Plan(layout,driver,grid);
            IntPtr dc=driver.Open(pages[0].Mode);
            bool active=false;
            try {
                var current=Verify(handle,request.Id);
                if (current.Error!=null) throw new PrinterProblem(current.Error);
                var doc=new DocInfo {Size=Marshal.SizeOf(typeof(DocInfo)),Title=request.Document,Output=null};
                Started=true;
                int id=StartDocW(dc,ref doc);
                Require(id>0);
                active=true;
                JobId=id;
                Program.Write(new {state="started",jobId=id});
                foreach (var page in pages) {
                    if (page.First!=0) Require(ResetDCW(dc,page.Mode)==dc);
                    var caps=new Caps(dc,request.Paper);
                    Require(grid.SameGrid(caps) && page.Pixels<=caps.Height &&
                        (caps.Height-page.Pixels)*25.4/grid.YDpi<=10);
                    using (var bitmap=layout.Paint(page.First,page.End,grid.Width)) {
                        Require(StartPage(dc)>0);
                        Draw(dc,bitmap,page.Pixels);
                        Require(EndPage(dc)>0);
                    }
                }
                Require(EndDoc(dc)>0);
                active=false;
                return new {state="sent",jobId=id};
            } finally {
                try { if (active) Require(AbortDoc(dc)>0); }
                finally { Require(DeleteDC(dc)); }
            }
        }
    }
}

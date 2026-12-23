using System;
using System.Collections.Generic;
using System.Text;

// Compiled only instead of Gdi.cs. No printer handle, driver, DC or spooler.
internal static partial class Printer {
    const string Attempt="88234feb-ad56-4a3b-abd1-96623e025a18";
    static int paper, height, open, docs, pages, draws, finished, aborted, resets;
    static string fault;
    static int Width { get { return paper==58?384:576; } }
    static void Assert(bool ok) { if (!ok) throw new Exception("Offline check: "+fault); }
    static QueueInfo Verify(IntPtr handle,string id) {
        Assert(id=="test-id");
        if (fault=="changed") throw new PrinterProblem("DEVICE");
        return new QueueInfo {Status=fault=="offline"?"offline":"ready"};
    }
    static int DocumentPropertiesW(IntPtr parent,IntPtr handle,string name,byte[] output,byte[] input,int flags) {
        Assert(parent==IntPtr.Zero && name=="Test");
        if (flags==0) return 220;
        Assert(flags==2 || flags==10);
        if (flags==2) { output[68]=220; output[86]=4; }
        else {
            Assert(input[86]==1 && BitConverter.ToInt16(input,82)==paper*10);
            if (fault=="strict" && BitConverter.ToInt16(input,80)>1000) return -1;
            Array.Copy(input,output,input.Length);
            if (fault=="copies") output[86]=2;
        }
        return 1;
    }
    static void Size(byte[] mode) {
        // Emulate a roll driver limited to a 100 mm page.
        int length=BitConverter.ToInt16(mode,80);
        height=(int)((fault=="A4"?2970:Math.Min(length,1000))*203.0/254);
    }
    static IntPtr CreateDCW(string driver,string device,string port,byte[] mode) {
        Assert(driver=="WINSPOOL" && device=="Test" && port==null);
        open++;
        Size(mode);
        return new IntPtr(1);
    }
    static bool DeleteDC(IntPtr dc) { open--; return true; }
    static IntPtr ResetDCW(IntPtr dc,byte[] mode) { resets++; Size(mode); return dc; }
    static int GetDeviceCaps(IntPtr dc,int index) {
        switch(index) {
            case 8: return Width;
            case 10: return height-10;
            case 88: case 90: return 203;
            case 110: return fault=="wide"?1680:(int)(paper*203/25.4);
            case 111: return height;
            default: throw new Exception();
        }
    }
    static int StartDocW(IntPtr dc,ref DocInfo info) {
        docs++;
        Assert(info.Title=="BILL-"+Attempt && info.Output==null && Started);
        return fault=="start"?0:91;
    }
    static int StartPage(IntPtr dc) { Assert(JobId==91); pages++; return fault=="page"?0:1; }
    static int EndPage(IntPtr dc) { return fault=="closePage"?0:1; }
    static int EndDoc(IntPtr dc) { finished++; return fault=="end"?0:1; }
    static int AbortDoc(IntPtr dc) { aborted++; return 1; }
    static int SetStretchBltMode(IntPtr dc,int mode) { return 1; }
    static int StretchDIBits(IntPtr dc,int x,int y,int w,int h,int sx,int sy,int sw,int sh,
                             IntPtr data,ref BitmapHeader header,int colors,int operation) {
        draws++;
        Assert(w==Width && w==sw && header.Width==w && header.Height==-sh &&
            h==sh && h>0 && h<=height-10 && data!=IntPtr.Zero && header.Bits==24);
        return fault=="draw"?0:fault=="partial"?h-1:h;
    }

    static void Run(string error,int mm,int count) {
        fault=error;
        paper=mm;
        open=docs=pages=draws=finished=aborted=resets=0;
        Started=false;
        JobId=null;
        var rows=new List<Row>();
        for (int i=0;i<count;i++) {
            rows.Add(new Row {Kind="strong",Text="Áo khoác rất dài cho bé · Hồng phấn · size 100"});
            rows.Add(new Row {Kind="pair",Text="2 × 65.000đ",Right="130.000đ"});
        }
        var request=new Request {Id="test-id",Rows=rows.ToArray(),Attempt=Attempt,Paper=mm};
        bool success=false;
        try {
            Send(IntPtr.Zero,new QueueInfo {Name="Test",Paper=mm},request);
            success=true;
        } catch (PrinterProblem) {}
        Assert(open==0 && success==(fault=="ok" || fault=="strict"));
        if (success) {
            Assert(docs==1 && finished==1 && aborted==0 && draws==pages && resets==pages-1);
            Assert(count==1?pages==1:pages>1);
        } else if (fault=="start") Assert(docs==1 && Started && JobId==null && aborted==0);
        else if (fault=="page" || fault=="draw" || fault=="partial" || fault=="closePage" || fault=="end")
            Assert(docs==1 && Started && JobId==91 && aborted==1);
        else Assert(!Started && docs==0 && pages==0);
    }

    static int Main(string[] args) {
        if (args.Length==1 && args[0]=="render") return Program.Main(args);
        Console.OutputEncoding=new UTF8Encoding(false);
        foreach (string label in new[]{"PDF","OneNote","Microsoft XPS Document Writer","FAX","Print to file"})
            Assert(QueueInfo.Unsafe("Bill",label,"USB001","",0));
        foreach (string port in new[]{"FILE:","PORTPROMPT:","PROMPT:","nul:","D:\\abc.prn","USB001,USB002"})
            Assert(QueueInfo.Unsafe("Bill","Driver",port,"",0));
        Assert(QueueInfo.Unsafe("Bill","Driver","USB001","",0x4000));
        Assert(!QueueInfo.Unsafe("Bill","Driver","USB001","",0));
        Assert(!QueueInfo.Unsafe("Bill","Driver","COM3:","Local Port",0));
        Assert(!QueueInfo.Unsafe("Bill","Driver","IP_192.0.2.1","Standard TCP/IP Port",0));
        Assert(!QueueInfo.Unsafe("Bill","Driver",@"\\server\queue","",16));
        Assert(QueueInfo.Roll(580)==58 && QueueInfo.Roll(800)==80 && QueueInfo.Roll(2100)==null);
        Assert(QueueInfo.ReadStatus(16,0)=="paper" && QueueInfo.ReadStatus(128,0)=="offline");
        Assert(QueueInfo.ReadStatus(0,0x400)=="offline" && QueueInfo.ReadStatus(1,0)=="error");
        var lookup=new Request {Attempt=Attempt};
        var ready=new QueueInfo {Status="ready"};
        Assert(Program.Match(lookup,ready,91,"BILL-"+Attempt,64)!=null);
        lookup.JobId=91;
        Assert(Program.Match(lookup,ready,89,"BILL-"+Attempt,0)==null);
        Assert(Program.Match(lookup,ready,91,"another document",0)==null);
        Assert(Program.Match(lookup,ready,91,"BILL-"+Attempt,32)!=null);
        foreach (int mm in new[]{58,80}) {
            Run("ok",mm,1);
            Run("ok",mm,75);
            Run("strict",mm,75);
            foreach (string error in new[]{"copies","changed","offline","wide","A4","start","page","draw","partial","closePage","end"})
                Run(error,mm,1);
        }
        Console.WriteLine("PASS");
        return 0;
    }
}

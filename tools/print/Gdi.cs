using System;
using System.Runtime.InteropServices;

// Production binding. The offline protocol tests omit this entire file.
internal static partial class Printer {
    static QueueInfo Verify(IntPtr handle,string id) { return new Queues().Verify(handle,id); }

    [DllImport("winspool.drv",CharSet=CharSet.Unicode,ExactSpelling=true)]
    static extern int DocumentPropertiesW(IntPtr parent,IntPtr printer,string name,[Out] byte[] output,byte[] input,int flags);
    [DllImport("gdi32.dll",CharSet=CharSet.Unicode,ExactSpelling=true)]
    static extern IntPtr CreateDCW(string driver,string device,string port,byte[] mode);
    [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern IntPtr ResetDCW(IntPtr dc,byte[] mode);
    [DllImport("gdi32.dll")] static extern int GetDeviceCaps(IntPtr dc,int index);
    [DllImport("gdi32.dll")] static extern int StartDocW(IntPtr dc,ref DocInfo info);
    [DllImport("gdi32.dll")] static extern int StartPage(IntPtr dc);
    [DllImport("gdi32.dll")] static extern int EndPage(IntPtr dc);
    [DllImport("gdi32.dll")] static extern int EndDoc(IntPtr dc);
    [DllImport("gdi32.dll")] static extern int AbortDoc(IntPtr dc);
    [DllImport("gdi32.dll")] static extern int SetStretchBltMode(IntPtr dc,int mode);
    [DllImport("gdi32.dll")] static extern int StretchDIBits(IntPtr dc,int x,int y,int w,int h,
        int sx,int sy,int sw,int sh,IntPtr data,ref BitmapHeader header,int colors,int operation);
}

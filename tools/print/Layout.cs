using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Globalization;
using System.Text.RegularExpressions;

// One measured line list and one rasterizer for both the GDI document and the
// offline sample. Coordinates use square pixels at the driver's horizontal DPI.
internal sealed class Layout : IDisposable {
    sealed class Line {
        internal string Text, Right, Kind;
        internal Font Font;
        internal int Top, Height, X, RightX;
    }
    readonly List<Line> lines=new List<Line>();
    readonly int width, dpi, inset, padding;
    readonly Font regular, bold, title, total, compact;
    readonly StringFormat format=StringFormat.GenericTypographic;
    int height;

    internal Layout(int paper,int pixels,int resolution) {
        width=pixels;
        dpi=resolution;
        inset=Mm(1);
        padding=Mm(2);
        float em=(paper==58?8.1f:9.1f)*dpi/72;
        regular=new Font("Arial",em,FontStyle.Regular,GraphicsUnit.Pixel);
        compact=new Font(regular.FontFamily,em*0.90f,FontStyle.Regular,GraphicsUnit.Pixel);
        bold=new Font(regular,FontStyle.Bold);
        total=new Font(regular.FontFamily,em*1.15f,FontStyle.Bold,GraphicsUnit.Pixel);
        title=new Font(regular.FontFamily,em*1.38f,FontStyle.Bold,GraphicsUnit.Pixel);
        format.FormatFlags|=StringFormatFlags.NoWrap;
    }

    int Mm(double mm) { return (int)Math.Ceiling(mm*dpi/25.4); }
    static void Setup(Graphics g) {
        g.PageUnit=GraphicsUnit.Pixel;
        g.TextRenderingHint=TextRenderingHint.SingleBitPerPixelGridFit;
    }
    int Measure(Graphics g,Font font,string text) {
        return (int)Math.Ceiling(g.MeasureString(text,font,PointF.Empty,format).Width);
    }

    IEnumerable<string> Wrap(Graphics g,Font font,string text,int available) {
        string line="";
        // Treat "size 90" as a single word and never split a Unicode grapheme.
        text=Regex.Replace(text,@"\b(size) +(?=\S)","$1\u00a0",RegexOptions.IgnoreCase);
        foreach (string word in text.Split(new[]{' '},StringSplitOptions.RemoveEmptyEntries)) {
            string combined=line.Length==0?word:line+" "+word;
            if (Measure(g,font,combined)<=available) { line=combined; continue; }
            if (line.Length!=0) yield return line;
            line="";
            if (Measure(g,font,word)<=available) { line=word; continue; }
            var parts=StringInfo.GetTextElementEnumerator(word);
            while (parts.MoveNext()) {
                string letter=parts.GetTextElement();
                if (Measure(g,font,line+letter)>available) {
                    if (line.Length==0) throw new PrinterProblem("DRIVER");
                    yield return line;
                    line="";
                }
                line+=letter;
            }
        }
        yield return line;
    }

    void Add(Graphics g,string kind,Font font,string text,string right) {
        int lineHeight=kind=="rule"?Mm(2.3):kind=="edge"?Mm(4):
            (int)Math.Ceiling(font.GetHeight(g))+(kind=="title" || kind=="total"?Mm(1.3):Mm(0.5));
        bool center=kind=="center" || kind=="title" || kind=="edge";
        lines.Add(new Line {Kind=kind,Text=text,Right=right,Font=font,Top=height,Height=lineHeight,
            X=center?(width-Measure(g,font,text))/2:inset,
            RightX=right==null?0:width-inset-Measure(g,font,right)});
        height+=lineHeight;
    }

    internal void Arrange(Row[] rows) {
        using (var surface=new Bitmap(1,1)) {
            surface.SetResolution(dpi,dpi);
            using (var g=Graphics.FromImage(surface)) {
                Setup(g);
                foreach (var row in rows) {
                    string kind=row.Kind;
                    Font font=kind=="title"?title:kind=="strong"?bold:kind=="total"?total:regular;
                    int available=width-2*inset;
                    if (kind=="center" && Measure(g,font,row.Text)>available && Measure(g,compact,row.Text)<=available)
                        font=compact;
                    if (row.Right!=null) {
                        int amount=Measure(g,font,row.Right);
                        if (amount>available) throw new PrinterProblem("DRIVER");
                        if (Measure(g,font,row.Text)+Mm(1.5)+amount<=available) {
                            Add(g,kind,font,row.Text,row.Right);
                            continue;
                        }
                    }
                    foreach (string text in Wrap(g,font,row.Text,available)) Add(g,kind,font,text,null);
                    if (row.Right!=null) Add(g,kind,font,"",row.Right);
                }
            }
        }
    }

    internal int Count { get { return lines.Count; } }
    internal int Height(int start,int end) {
        return (end==Count?height:lines[end].Top)-lines[start].Top+padding*2;
    }
    internal int Fit(int start,int maxHeight) {
        int end=start;
        while (end<Count && Height(start,end+1)<=maxHeight) end++;
        if (end==start) throw new PrinterProblem("DRIVER");
        return end;
    }

    internal Bitmap Paint(int start,int end,int sheetWidth) {
        int h=Height(start,end);
        if (h>65000 || (long)h*sheetWidth>34000000) throw new PrinterProblem("DRIVER");
        var page=new Bitmap(sheetWidth,h,PixelFormat.Format24bppRgb);
        try {
            page.SetResolution(dpi,dpi);
            using (var g=Graphics.FromImage(page))
            using (var pen=new Pen(Color.Black,Math.Max(1,dpi/160))) {
                Setup(g);
                g.Clear(Color.White);
                g.TranslateTransform((sheetWidth-width)/2,0);
                for (int i=start;i<end;i++) {
                    var line=lines[i];
                    int y=padding+line.Top-lines[start].Top;
                    int middle=y+line.Height/2;
                    if (line.Kind=="rule") {
                        g.DrawLine(pen,inset,middle,width-1-inset,middle);
                        continue;
                    }
                    if (line.Kind=="edge") {
                        g.DrawLine(pen,1,middle,width-2,middle);
                        foreach (int x in new[]{1,width-2}) g.DrawLine(pen,x,y+1,x,y+line.Height-2);
                        if (line.Text.Length>0) g.FillRectangle(Brushes.White,line.X-2,y,width-2*line.X+4,line.Height);
                    }
                    int baseline=y+(int)Math.Floor((line.Height-line.Font.GetHeight(g))/2);
                    g.DrawString(line.Text,line.Font,Brushes.Black,line.X,baseline,format);
                    if (line.Right!=null) g.DrawString(line.Right,line.Font,Brushes.Black,line.RightX,baseline,format);
                }
            }
            return page;
        } catch { page.Dispose(); throw; }
    }

    internal static void Sample(Request request) {
        bool narrow=request.Paper==58;
        using (var layout=new Layout(request.Paper,narrow?384:576,203)) {
            layout.Arrange(request.Rows);
            using (var page=layout.Paint(0,layout.Count,narrow?464:640))
            using (var png=new System.IO.MemoryStream()) {
                page.Save(png,ImageFormat.Png);
                png.WriteTo(Console.OpenStandardOutput());
            }
        }
    }

    public void Dispose() {
        regular.Dispose();
        compact.Dispose();
        bold.Dispose();
        title.Dispose();
        total.Dispose();
        format.Dispose();
    }
}

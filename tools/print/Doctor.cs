using System;
using System.Collections.Generic;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

internal static class Doctor {
    // Only these labels and counts can leave Windows in a shared report.
    // The setup screen, under the app's permissions, shows local queue names.
    static string Brand(QueueInfo queue) {
        string model=(queue.Maker+" "+queue.Driver).ToUpperInvariant();
        foreach (string brand in new[]{"EPSON","XPRINTER","GPRINTER","ZJIANG","BIXOLON","STAR MICRONICS",
            "BIRCH","BROTHER","RONGTA","HPRT","ZEBRA","CITIZEN","POSBANK","MICROSOFT","CANON","HP"}) {
            if (Regex.IsMatch(model,@"\b"+brand+@"\b")) return brand;
        }
        return "Hãng khác";
    }

    static int Main() {
        Console.OutputEncoding=new UTF8Encoding(false);
        var status=new Dictionary<string,string> {{"ready","Sẵn sàng theo Windows"},{"offline","Ngoại tuyến"},
            {"paper","Kiểm tra giấy"},{"error","Đang báo lỗi"},{"unknown","Chưa rõ trạng thái"}};
        Console.WriteLine("Kiểm tra máy in bill · Chỉ đọc · Chưa kiểm chứng máy thật");
        Console.WriteLine("Chạy tại máy và tài khoản Windows dùng để mở ứng dụng.");
        Console.WriteLine("Báo cáo ẩn tên hàng đợi, máy tính, tài khoản, địa chỉ mạng và tài liệu.");
        using (var timer=new Timer(delegate {
            Console.WriteLine("Windows chưa trả lời. Kiểm tra Printers & scanners.");
            Environment.Exit(1);
        },null,12000,Timeout.Infinite)) {
            string service=Queues.Spooler();
            Console.WriteLine("Print Spooler · "+(service=="running"?"Đang chạy":service=="stopped"?"Đã dừng":"Không đọc được trạng thái"));
            try {
                var queues=new Queues().List();
                int index=0,allowed=0;
                foreach (var q in queues) {
                    if (!q.Blocked) allowed++;
                    Console.WriteLine("#{0} · {1} · {2} · {3} · {4} · {5}",++index,Brand(q),
                        q.Blocked?"Không dùng để in bill":q.Connection,
                        q.Driver.Length==0?"Thiếu driver":"Có driver",status[q.Status],
                        q.Paper.HasValue?q.Paper+" mm":"Chưa rõ khổ cuộn");
                }
                Console.WriteLine("Tìm thấy {0} hàng đợi · Có thể kiểm tra {1} máy.",index,allowed);
                if (allowed>0) Console.WriteLine("Chọn đúng máy trong Cài đặt → Máy in bill và kiểm tra một tờ IN THỬ.");
            } catch {
                Console.WriteLine("Không đọc được hàng đợi. Kiểm tra Print Spooler và quyền xem máy in.");
                return 1;
            }
        }
        Console.WriteLine("Nếu thiếu máy, mở Settings → Printers & scanners và kiểm tra trang thử Windows.");
        return 0;
    }
}

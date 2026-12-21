# -*- coding: utf-8 -*-
"""班级小管家本地服务器：对所有响应禁用缓存，确保双击启动器总是加载最新代码。

比 python -m http.server 多做一件事：发送 no-store 响应头，避免浏览器
用旧的 JS/CSS 缓存（改了代码却看到旧界面）。用法：python serve.py 8765
"""
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class NoCacheHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def log_message(self, fmt, *args):
        # 静默访问日志，避免最小化的命令行窗口刷屏
        pass


def main():
    try:
        port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    except ValueError:
        port = 8765
    server = ThreadingHTTPServer(("127.0.0.1", port), NoCacheHandler)
    print("班级小管家本地服务：http://127.0.0.1:%d/" % port)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()

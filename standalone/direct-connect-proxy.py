#!/usr/bin/env python3
"""Local CONNECT-only proxy for Gemini Web (ikhsan3adi/gemini-web2api).

The Go server is statically linked and pure-Go DNS cannot resolve on Android
(/etc/resolv.conf is absent / points to a closed local resolver). This helper
listens on 127.0.0.1:18444, resolves upstream names with the Android system
resolver, tunnels TLS bytes unchanged, and only allows Google hosts.
"""
import asyncio
import sys

LISTEN_HOST = "127.0.0.1"
LISTEN_PORT = 18444
ALLOWED_SUFFIXES = (
    "google.com",
    "googleusercontent.com",
    "gstatic.com",
    "googleapis.com",
    "googlevideo.com",
    "gvt1.com",
    "ggpht.com",
)


def allowed(host: str) -> bool:
    h = host.lower().rstrip(".")
    return any(h == s or h.endswith("." + s) for s in ALLOWED_SUFFIXES)


async def pipe(reader, writer):
    try:
        while True:
            data = await reader.read(65536)
            if not data:
                break
            writer.write(data)
            await writer.drain()
    except Exception:
        pass
    finally:
        try:
            writer.close()
        except Exception:
            pass


async def handle(reader, writer):
    try:
        request = await reader.readline()
        if not request:
            writer.close()
            return
        parts = request.decode("latin1").strip().split()
        if len(parts) < 2 or parts[0].upper() != "CONNECT":
            writer.write(b"HTTP/1.1 405 Method Not Allowed\r\nContent-Length: 0\r\n\r\n")
            await writer.drain()
            return
        while True:
            line = await reader.readline()
            if not line or line in (b"\r\n", b"\n"):
                break
        target = parts[1]
        host, sep, port = target.rpartition(":")
        if not sep:
            host, port = target, "443"
        if not allowed(host):
            writer.write(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n")
            await writer.drain()
            return
        ur, uw = await asyncio.wait_for(asyncio.open_connection(host, int(port)), timeout=15)
        writer.write(b"HTTP/1.1 200 Connection Established\r\n\r\n")
        await writer.drain()
        await asyncio.gather(pipe(reader, uw), pipe(ur, writer))
    except Exception as e:
        try:
            writer.write(b"HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n")
            await writer.drain()
        except Exception:
            pass
        sys.stderr.write("proxy error: %s\n" % e)
        sys.stderr.flush()
    finally:
        try:
            writer.close()
        except Exception:
            pass


async def main():
    server = await asyncio.start_server(handle, LISTEN_HOST, LISTEN_PORT, limit=256 * 1024)
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    asyncio.run(main())

#!/usr/bin/env python3
"""Set the Title of a PDF without re-encoding it (search engines show this title for the file).

Appends an incremental update (new Info object + xref section/stream), so the original bytes stay as they are.
If the file carries an XMP packet with dc:title, that title is replaced in place using the packet padding
(stream length unchanged). Usage: scripts/pdf-title.py file.pdf "Title" [file.pdf "Title" ...]
"""
import re, sys, struct

def pdf_str(s):  # UTF-16BE with BOM, as hex string
    return "<FEFF" + s.encode("utf-16-be").hex().upper() + ">"

def set_xmp(b, title):
    m = re.search(rb'(<dc:title>\s*<rdf:Alt>\s*<rdf:li xml:lang="x-default">)(.*?)(</rdf:li>)', b, re.S)
    if not m: return b
    new = title.replace("&", "&amp;").replace("<", "&lt;").encode()
    delta = len(new) - len(m.group(2))
    end = b.find(b"<?xpacket end", m.end())
    pad = re.search(rb"(\s+)$", b[m.end():end])
    if end < 0 or not pad or len(pad.group(1)) - delta < 100:
        sys.exit("XMP padding too small, not touching the file")
    body = b[m.end():end]
    body = body[: len(body) - delta] if delta > 0 else body + b" " * -delta
    return b[: m.start(2)] + new + b[m.end(2): m.end()] + body + b[end:]

def last_trailer(b):
    sx = int(re.findall(rb"startxref\s+(\d+)", b)[-1])
    tail = b[sx:]
    if tail.startswith(b"xref"):
        d = tail[tail.find(b"trailer"):]
        return sx, False, d
    return sx, True, tail[: tail.find(b"stream")]  # xref stream dict

def main(path, title):
    b = open(path, "rb").read()
    b = set_xmp(b, title)
    sx, is_stream, d = last_trailer(b)
    root = re.search(rb"/Root\s+(\d+ \d+ R)", d).group(1).decode()
    idm = re.search(rb"/ID\s*\[.*?\]", d, re.S)
    n = max(int(x) for x in re.findall(rb"(?<![\d])(\d+)\s+\d+\s+obj\b", b))
    n = max(n + 1, int(re.search(rb"/Size\s+(\d+)", d).group(1)))
    out = bytearray(b if b.endswith(b"\n") else b + b"\n")
    info_off = len(out)
    out += f"{n} 0 obj\n<</Title {pdf_str(title)}>>\nendobj\n".encode()
    xref_off = len(out)
    tail = f"/Size {n + 2 if is_stream else n + 1}/Root {root}/Info {n} 0 R/Prev {sx}".encode() + ((b"/" + idm.group(0)[1:]) if idm else b"")
    if is_stream:
        rows = b"".join(struct.pack(">BIH", 1, o, 0) for o in (info_off, xref_off))
        out += f"{n + 1} 0 obj\n<</Type/XRef/W[1 4 2]/Index[{n} 2]/Length {len(rows)}".encode() + tail + b">>\nstream\n" + rows + b"\nendstream\nendobj\n"
    else:
        out += f"xref\n{n} 1\n{info_off:010d} 00000 n \ntrailer\n<<".encode() + tail + b">>\n"
    out += f"startxref\n{xref_off}\n%%EOF\n".encode()
    open(path, "wb").write(out)

if __name__ == "__main__":
    a = sys.argv[1:]
    if not a or len(a) % 2: sys.exit(__doc__)
    for i in range(0, len(a), 2): main(a[i], a[i + 1])

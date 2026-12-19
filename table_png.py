"""将 qrcode 矩阵直接编码为灰度 PNG，四格白边，保持原桌码下载格式。"""
import base64
import struct
import zlib

import qrcode


def _chunk(tag, data):
    return (struct.pack('>I', len(data)) + tag + data
            + struct.pack('>I', zlib.crc32(tag + data)))


def table_image(url):
    qr = qrcode.QRCode(border=4)
    qr.add_data(url)
    grid = qr.get_matrix()
    scale = 7
    size = len(grid) * scale
    pixels = bytearray()
    for line in grid:
        row = bytes(value for black in line for value in [0 if black else 255] * scale)
        pixels.extend((b'\x00' + row) * scale)
    header = struct.pack('>IIBBBBB', size, size, 8, 0, 0, 0, 0)
    png = (b'\x89PNG\r\n\x1a\n' + _chunk(b'IHDR', header)
           + _chunk(b'IDAT', zlib.compress(pixels)) + _chunk(b'IEND', b''))
    return 'data:image/png;base64,' + base64.b64encode(png).decode('ascii')

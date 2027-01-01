"""Windows Compression API. Keep each LZMS block independently decodable."""
import ctypes as ct
import hashlib
import struct
import zlib
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipInfo

BLOCK = 8 * 1024 * 1024
LZMS = 5
api = ct.WinDLL('cabinet.dll', use_last_error=True, winmode=0x800)


def compress_blocks(path, stream):
    handle = ct.c_void_p()
    if not api.CreateCompressor(LZMS, None, ct.byref(handle)):
        raise ct.WinError(ct.get_last_error())
    try:
        buffer = ct.create_string_buffer(2 * BLOCK)
        size = ct.c_size_t()
        with path.open('rb') as source:
            while data := source.read(BLOCK):
                if not api.Compress(handle, data, len(data), buffer, len(buffer), ct.byref(size)):
                    raise ct.WinError(ct.get_last_error())
                chunk = buffer[:size.value] if size.value < len(data) else data
                stream.write(struct.pack('<II', len(data), len(chunk)))
                stream.write(chunk)
    finally:
        api.CloseCompressor(handle)


def add_files(archive, files):
    # Only large native binaries benefit enough to justify LZMS decode time.
    seen = {}
    for key, path in sorted(files.items()):
        if key.endswith(('.lzms', '.copy')):
            raise ValueError(key)
        if path.suffix in ('.exe', '.dll', '.dat', '.bin', '.wasm') and path.stat().st_size >= 256 * 1024:
            with archive.open(ZipInfo(key + '.lzms'), 'w') as entry:
                compress_blocks(path, entry)
            continue
        data = path.read_bytes()
        digest = hashlib.sha256(data).digest()
        if digest in seen:
            archive.writestr(key + '.copy', seen[digest])
            continue
        seen[digest] = key
        method = ZIP_DEFLATED if len(zlib.compress(data, 9)) - 6 < len(data) else ZIP_STORED
        archive.writestr(key, data, method, compresslevel=9)

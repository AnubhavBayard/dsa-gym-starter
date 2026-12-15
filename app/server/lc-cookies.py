# Prints the two leetcode.com cookies of the first signed-in browser (Brave, then Chrome, then Chromium; Default
# profile) as JSON on stdout, for the gym server's pipe (shared/leetcode.ts runs it with python3 -I for each LeetCode
# call). Never writes them anywhere else.
# On failure it prints one code word on stderr and exits 1: no traceback, which could carry cookie bytes.
import hashlib, json, os, sqlite3, subprocess, sys

MAC = sys.platform == 'darwin'


def die(code):
    sys.stderr.write(code + '\n')
    sys.exit(1)


if MAC:
    # macOS: AES comes from the system (CommonCrypto), so no pip module is needed; python3 -I could not see a --user one
    import ctypes
    _cc = ctypes.CDLL('/usr/lib/libSystem.B.dylib')
    _cc.CCCrypt.restype = ctypes.c_int32
    _cc.CCCrypt.argtypes = [ctypes.c_uint32, ctypes.c_uint32, ctypes.c_uint32, ctypes.c_char_p, ctypes.c_size_t,
                            ctypes.c_char_p, ctypes.c_char_p, ctypes.c_size_t, ctypes.c_char_p, ctypes.c_size_t,
                            ctypes.POINTER(ctypes.c_size_t)]

    def aes_cbc_decrypt(key, data):
        out = ctypes.create_string_buffer(len(data))
        moved = ctypes.c_size_t(0)
        # kCCDecrypt, kCCAlgorithmAES, no options (CBC, padding left in: read() strips it)
        if _cc.CCCrypt(1, 0, 0, key, len(key), b' ' * 16, data, len(data), out, len(data), ctypes.byref(moved)) != 0:
            raise ValueError('CCCrypt failed')
        return out.raw[:moved.value]
else:
    try:
        from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
    except Exception:
        die('no-module')

    def aes_cbc_decrypt(key, data):
        d = Cipher(algorithms.AES(key), modes.CBC(b' ' * 16)).decryptor()
        return d.update(data) + d.finalize()

# (folder under ~/.config, or ~/Library/Application Support on macOS; the keyring or keychain item with the key)
if MAC:
    BASE = '~/Library/Application Support'
    BROWSERS = [('BraveSoftware/Brave-Browser', 'Brave Safe Storage'),
                ('Google/Chrome', 'Chrome Safe Storage'),
                ('Chromium', 'Chromium Safe Storage')]
else:
    BASE = '~/.config'
    BROWSERS = [('BraveSoftware/Brave-Browser', 'Brave Safe Storage'),
                ('google-chrome', 'Chrome Safe Storage'),
                ('chromium', 'Chromium Safe Storage')]


class NeedKeyring(Exception):
    pass


def keyring_secret(label):
    """The browser's key from the desktop keyring (needed for v11 cookies). None: no keyring or no such item."""
    try:
        import secretstorage
    except Exception:
        raise NeedKeyring('no-module')
    try:
        conn = secretstorage.dbus_init()
        for coll in secretstorage.get_all_collections(conn):
            if coll.is_locked():
                continue
            for it in coll.get_all_items():
                if it.get_label() == label:
                    return it.get_secret()
    except Exception:
        pass
    raise NeedKeyring('keyring-locked')


def keychain_secret(service):
    """macOS: the browser's key from the login keychain. The first read makes macOS ask (Always Allow keeps it quiet)."""
    try:
        r = subprocess.run(['/usr/bin/security', 'find-generic-password', '-w', '-s', service], capture_output=True, timeout=110)
    except Exception:
        raise NeedKeyring('keychain')
    if r.returncode != 0:
        raise NeedKeyring('keychain')
    return r.stdout.rstrip(b'\n')


# The tag of cookies encrypted with the stored key: v10 on macOS (keychain), v11 on Linux (keyring)
STORED = b'v10' if MAC else b'v11'


def stored_key(label):
    if MAC:
        return hashlib.pbkdf2_hmac('sha1', keychain_secret(label), b'saltysalt', 1003, 16)
    return hashlib.pbkdf2_hmac('sha1', keyring_secret(label), b'saltysalt', 1, 16)


def read(db, label):
    # Linux v10: a browser with no keyring (WSL, a bare window manager) encrypts with Chromium's fixed password "peanuts"
    keys = {} if MAC else {b'v10': hashlib.pbkdf2_hmac('sha1', b'peanuts', b'saltysalt', 1, 16)}
    # immutable: the browser keeps the file open; this reads it without a lock
    con = sqlite3.connect('file:' + db + '?immutable=1', uri=True)
    version = int(con.execute("select value from meta where key='version'").fetchone()[0])
    out = {}
    for name, enc in con.execute(
            "select name, encrypted_value from cookies where host_key in ('.leetcode.com','leetcode.com') "
            "and name in ('LEETCODE_SESSION','csrftoken') order by expires_utc"):
        tag = bytes(enc[:3])
        if tag == STORED and tag not in keys:
            keys[tag] = stored_key(label)
        if tag not in keys:
            continue
        plain = aes_cbc_decrypt(keys[tag], bytes(enc[3:]))
        plain = plain[:-plain[-1]]  # PKCS#7 padding
        if version >= 24:
            plain = plain[32:]  # cookie db version 24+: a sha256 of the host comes first
        out[name] = plain.decode('ascii')
    return out


def cookie_db(folder):
    """The profile's cookie file, or None. macOS: Default/Cookies or, in newer browsers, Default/Network/Cookies."""
    root = os.path.join(os.path.expanduser(BASE), folder, 'Default')
    found = [p for p in [os.path.join(root, 'Cookies')] + ([os.path.join(root, 'Network', 'Cookies')] if MAC else [])
             if os.path.exists(p)]
    return max(found, key=os.path.getmtime) if found else None


found, why = False, 'signed-out'
for folder, label in BROWSERS:
    db = cookie_db(folder)
    if not db:
        continue
    found = True
    try:
        out = read(db, label)
    except NeedKeyring as e:
        why = str(e)
        continue
    except Exception:
        why = why if why != 'signed-out' else 'unreadable'
        continue
    if set(out) == {'LEETCODE_SESSION', 'csrftoken'} and out['LEETCODE_SESSION']:
        print(json.dumps(out))
        sys.exit(0)
die(why if found else 'no-browser')

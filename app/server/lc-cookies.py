# Prints his two leetcode.com cookies from Brave's Default profile as JSON on stdout, for the gym server's pipe
# (shared/leetcode.ts runs it with python3 -I for each LeetCode call). Never writes them anywhere else.
# On failure it prints one code word on stderr and exits 1: no traceback, which could carry cookie bytes.
import hashlib, json, os, sqlite3, sys


def die(code):
    sys.stderr.write(code + '\n')
    sys.exit(1)


try:
    import secretstorage
    from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
except Exception:
    die('no-module')

DB = os.path.expanduser('~/.config/BraveSoftware/Brave-Browser/Default/Cookies')
if not os.path.exists(DB):
    die('no-brave')

try:
    conn = secretstorage.dbus_init()
    secret = None
    for coll in secretstorage.get_all_collections(conn):
        if coll.is_locked():
            continue
        for it in coll.get_all_items():
            if it.get_label() == 'Brave Safe Storage':
                secret = it.get_secret()
except Exception:
    die('keyring-locked')
if secret is None:
    die('keyring-locked')
key = hashlib.pbkdf2_hmac('sha1', secret, b'saltysalt', 1, 16)

try:
    # immutable: Brave keeps the file open; this reads it without a lock
    con = sqlite3.connect('file:' + DB + '?immutable=1', uri=True)
    version = int(con.execute("select value from meta where key='version'").fetchone()[0])
    out = {}
    for name, enc in con.execute(
            "select name, encrypted_value from cookies where host_key in ('.leetcode.com','leetcode.com') "
            "and name in ('LEETCODE_SESSION','csrftoken') order by expires_utc"):
        if enc[:3] != b'v11':
            continue
        d = Cipher(algorithms.AES(key), modes.CBC(b' ' * 16)).decryptor()
        plain = d.update(enc[3:]) + d.finalize()
        plain = plain[:-plain[-1]]  # PKCS#7 padding
        if version >= 24:
            plain = plain[32:]  # cookie db version 24+: a sha256 of the host comes first
        out[name] = plain.decode('ascii')
except Exception:
    die('unreadable')
if set(out) != {'LEETCODE_SESSION', 'csrftoken'} or not out['LEETCODE_SESSION']:
    die('signed-out')
print(json.dumps(out))

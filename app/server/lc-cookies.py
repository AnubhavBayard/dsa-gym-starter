# Prints the two leetcode.com cookies of the first signed-in browser (Brave, then Chrome, then Chromium; Default
# profile) as JSON on stdout, for the gym server's pipe (shared/leetcode.ts runs it with python3 -I for each LeetCode
# call). Never writes them anywhere else.
# On failure it prints one code word on stderr and exits 1: no traceback, which could carry cookie bytes.
import hashlib, json, os, sqlite3, sys


def die(code):
    sys.stderr.write(code + '\n')
    sys.exit(1)


try:
    from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
except Exception:
    die('no-module')

# (folder under ~/.config, the desktop-keyring item that holds the browser's key)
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


def read(db, label):
    # v10: a browser with no keyring (WSL, a bare window manager) encrypts with Chromium's fixed password "peanuts"
    keys = {b'v10': hashlib.pbkdf2_hmac('sha1', b'peanuts', b'saltysalt', 1, 16)}
    # immutable: the browser keeps the file open; this reads it without a lock
    con = sqlite3.connect('file:' + db + '?immutable=1', uri=True)
    version = int(con.execute("select value from meta where key='version'").fetchone()[0])
    out = {}
    for name, enc in con.execute(
            "select name, encrypted_value from cookies where host_key in ('.leetcode.com','leetcode.com') "
            "and name in ('LEETCODE_SESSION','csrftoken') order by expires_utc"):
        tag = bytes(enc[:3])
        if tag == b'v11' and tag not in keys:
            keys[tag] = hashlib.pbkdf2_hmac('sha1', keyring_secret(label), b'saltysalt', 1, 16)
        if tag not in keys:
            continue
        d = Cipher(algorithms.AES(keys[tag]), modes.CBC(b' ' * 16)).decryptor()
        plain = d.update(enc[3:]) + d.finalize()
        plain = plain[:-plain[-1]]  # PKCS#7 padding
        if version >= 24:
            plain = plain[32:]  # cookie db version 24+: a sha256 of the host comes first
        out[name] = plain.decode('ascii')
    return out


found, why = False, 'signed-out'
for folder, label in BROWSERS:
    db = os.path.join(os.path.expanduser('~/.config'), folder, 'Default', 'Cookies')
    if not os.path.exists(db):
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

"""Generate SH6's static SCP reference. Run manually or from a daily timer."""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import tempfile
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = 'https://www.supercheckpartial.com/'
LIMIT = 16 * 1024 * 1024


def fetch(path, tag='', limit=LIMIT):
    headers = {'User-Agent': 'SH6-SCP/1.0 (+https://s53m.com/SH6/)'}
    if tag:
        headers['If-None-Match'] = '"' + tag + '"'
    try:
        with urlopen(Request(ROOT + path, headers=headers), timeout=45) as response:
            data = response.read(limit + 1)
            if len(data) > limit:
                raise ValueError('Oversized SCP response')
            return data
    except HTTPError as exc:
        if exc.code != 304 or not tag:
            raise
        return None


def project(path, digest):
    db = sqlite3.connect(path.resolve().as_uri() + '?mode=ro&immutable=1', uri=True)
    try:
        db.execute('pragma trusted_schema=off')
        if db.execute('pragma integrity_check').fetchall() != [('ok',)]:
            raise ValueError('Invalid SCP database')
        meta = dict(db.execute('select key,value from metadata'))
        generated = meta['generated']
        datetime.datetime.strptime(generated, '%Y-%m-%dT%H:%M:%SZ')
        rows = list(db.execute('select callsign,annual_rate,modes,contests,verified from callsigns'))
        if not rows or len(rows) != int(meta['callsigns']) or len({r[0] for r in rows}) != len(rows):
            raise ValueError('Invalid SCP count')
        return dict(generated=generated, sha256=digest, rows=rows)
    finally:
        db.close()


def validate(snapshot):
    rows = snapshot['rows']
    datetime.datetime.strptime(snapshot['generated'], '%Y-%m-%dT%H:%M:%SZ')
    if not re.fullmatch('[a-f0-9]{64}', snapshot['sha256']):
        raise ValueError('Bad digest')
    if not 0 < len(rows) <= 300000 or len(set(r[0] for r in rows)) != len(rows):
        raise ValueError('Invalid SCP count')
    for call, *values in rows:
        if len(values) != 4 or not re.fullmatch('[A-Z0-9/]{2,24}', call) or any(
            type(x) is not int or not 0 <= x <= high
            for x, high in zip(values, [2**31-1, 31, 2**31-1, 127])
        ):
            raise ValueError('Unsupported SCP row')


def previous(out):
    try:
        if out.stat().st_size <= 16000000:
            snapshot = json.loads(out.read_bytes())
            validate(snapshot)
            return snapshot
    except (FileNotFoundError, KeyError, TypeError, IndexError, ValueError):
        pass
    return {}


def update(args):
    out = args.output.resolve()
    old = previous(out)
    if args.file:
        data = args.file.read_bytes()
        expected = args.sha256
    else:
        stamp = Path(str(out) + '.checked')
        if stamp.exists() and time.time() - stamp.stat().st_mtime < 86400:
            return
        stamp.touch()
        files = json.loads(fetch('api/v1/files', limit=512000))
        info = next(f for f in files if f['name'] == 'SCP.DB')
        expected = info['etag'].strip('"')
        if not 0 < info['size'] <= LIMIT or not re.fullmatch('[a-f0-9]{64}', expected):
            raise ValueError('Invalid SCP metadata')
        if old.get('sha256') == expected:
            return
        data = fetch('downloads/SCP.DB', old.get('sha256', ''))
        if data is None:
            return
        if len(data) != info['size']:
            raise ValueError('Incorrect SCP size')
    if len(data) > LIMIT or hashlib.sha256(data).hexdigest() != expected:
        raise ValueError('Incorrect SCP checksum')
    with tempfile.TemporaryDirectory(dir=out.parent) as tmp:
        source = Path(tmp) / 'SCP.DB'
        source.write_bytes(data)
        result = project(source, expected)
        validate(result)
        if result['generated'] < old.get('generated', ''):
            raise ValueError('Older SCP snapshot')
        target = Path(tmp) / 'scp.json'
        target.write_text(json.dumps(result, separators=(',', ':')))
        if target.stat().st_size > 16000000:
            raise ValueError('Oversized SCP projection')
        os.replace(target, out)
        print(result['generated'], len(result['rows']))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=Path(__file__).resolve().parents[1]/'data/scp.json')
    parser.add_argument('--file', type=Path)
    parser.add_argument('--sha256')
    update(parser.parse_args())

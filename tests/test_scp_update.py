"""Offline publication and failure controls for the optional SCP reference."""
import hashlib
import importlib.util
import json
from pathlib import Path
import sqlite3
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('update_scp', Path(__file__).resolve().parents[1]/'scripts/update-scp.py')
scp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(scp)


class ScpTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        source = Path(tmp.name)/'SCP.DB'
        with sqlite3.connect(source) as db:
            db.executescript("""
            create table metadata(key,value);
            insert into metadata values('generated','2027-01-01T00:03:48Z'),('callsigns','1');
            create table callsigns(callsign,annual_rate,modes,contests,verified);
            insert into callsigns values('TK0C',0,1,1,1);
            """)
        db.close()
        self.out = source.with_suffix('.json')
        self.data = source.read_bytes()
        self.digest = hashlib.sha256(self.data).hexdigest()
        self.args = SimpleNamespace(output=self.out, file=source, sha256=self.digest)

    def test_bad_hash_and_schema_preserve_previous(self):
        scp.update(self.args)
        original = self.out.read_bytes()
        self.args.file.write_bytes(b'broken')
        with self.assertRaises(ValueError):
            scp.update(self.args)
        self.args.sha256 = hashlib.sha256(b'broken').hexdigest()
        with self.assertRaises(sqlite3.DatabaseError):
            scp.update(self.args)
        self.assertEqual(self.out.read_bytes(), original)

    def test_repair_and_throttle(self):
        self.args.file = None
        self.out.write_text(json.dumps({'sha256': self.digest}))
        meta = [{'name':'SCP.DB','size':len(self.data),'etag':self.digest}]
        with patch.object(scp, 'fetch', side_effect=[json.dumps(meta), self.data]) as request:
            scp.update(self.args)
            scp.update(self.args)
            self.assertEqual(request.call_count, 2)
            self.assertEqual(scp.previous(self.out)['rows'][0][0], 'TK0C')


if __name__ == '__main__':
    unittest.main()

"""Regression checks for release retries and artifact integrity."""

import io
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import patch

import release


VERSION = "0.1.0"
COMMIT = "a" * 40
TARBALL = b"tested npm tarball"
NPM_URL = f"{release.REGISTRY}/{release.CORE}/-/core-{VERSION}.tgz"
METADATA = {"npm": {"sha256": release.sha256(TARBALL), "integrity": release.sri(TARBALL)}}


class RegistryChecks(unittest.TestCase):
    def test_matching_npm_is_verified(self):
        entry = {"dist": {"tarball": NPM_URL, "integrity": METADATA["npm"]["integrity"]}}
        with patch.object(release, "npm_entry", return_value=(entry, VERSION, "Quick start")), \
                patch.object(release, "get", return_value=TARBALL) as download:
            record = release.registry_record("npm", VERSION, COMMIT, METADATA, readme=True)
        self.assertEqual(record, {"url": NPM_URL, "sha256": METADATA["npm"]["sha256"]})
        download.assert_called_once_with(NPM_URL)

    def test_missing_version_is_not_a_matching_version(self):
        with patch.object(release, "npm_entry", return_value=(None, None, None)):
            self.assertIsNone(release.registry_record("npm", VERSION, COMMIT, METADATA))

    def test_checksums_and_latest_stop_resumption(self):
        entry = {"dist": {"tarball": NPM_URL, "integrity": METADATA["npm"]["integrity"]}}
        with patch.object(release, "npm_entry", return_value=(entry, "0.2.0", "")):
            with self.assertRaisesRegex(release.Pending, "npm latest"):
                release.registry_record("npm", VERSION, COMMIT, METADATA)
        with patch.object(release, "npm_entry", return_value=(entry, VERSION, "")), \
                patch.object(release, "get", return_value=b"other bytes"):
            with self.assertRaisesRegex(RuntimeError, "checksum differs"):
                release.registry_record("npm", VERSION, COMMIT, METADATA)

    def test_older_version_cannot_replace_latest(self):
        packument = {"name": release.CORE, "versions": {"0.2.0": {}},
                     "dist-tags": {"latest": "0.2.0"}}
        with patch.object(release, "get_json", return_value=packument):
            with self.assertRaisesRegex(RuntimeError, "Refusing to move npm latest"):
                release.npm_entry(VERSION, check_latest=True)

    def test_crate_disagreement_and_yanked_version_are_errors(self):
        row = b'{"name":"degu-gfx","vers":"0.1.0","yanked":true}'
        with patch.object(release, "get", return_value=row), patch.object(release.time, "sleep"), \
                patch.object(release, "get_json", return_value=None):
            with self.assertRaisesRegex(release.Pending, "disagree"):
                release.crate_entry(VERSION)
        api = {"version": {"num": VERSION, "yanked": True}}
        with patch.object(release, "get", return_value=row), patch.object(release.time, "sleep"), \
                patch.object(release, "get_json", return_value=api):
            with self.assertRaisesRegex(RuntimeError, "yanked"):
                release.crate_entry(VERSION)

    def test_absent_public_release_times_out_without_installing(self):
        with patch.object(release.time, "sleep"), patch.object(release, "registry_record", return_value=None), \
                patch.object(release, "verify_installs") as install, \
                patch.object(release, "candidate", return_value=METADATA), \
                patch("sys.argv", ["release.py", "verify", VERSION, COMMIT, "unused"]):
            with self.assertRaisesRegex(RuntimeError, "did not become ready"):
                release.main()
        install.assert_not_called()

    def test_partial_publication_retries_only_missing_package(self):
        present = {"sha256": "matching hash"}
        for records, expected in [((present, None), {"crate_needed": "false", "npm_needed": "true"}),
                                  ((None, present), {"crate_needed": "true", "npm_needed": "false"}),
                                  ((present, present), {"crate_needed": "false", "npm_needed": "false"})]:
            with self.subTest(records=records), patch.object(release, "check_tag"), \
                    patch.object(release, "candidate", return_value=METADATA), \
                    patch.object(release, "registry_record", side_effect=records), \
                    patch.object(release, "log"), patch.object(release, "output") as output, \
                    patch("sys.argv", ["release.py", "prepublish", VERSION, COMMIT, "unused"]):
                release.main()
                output.assert_called_once_with(**expected)

    def test_registry_error_keeps_both_uploads_disabled(self):
        with patch.object(release, "check_tag"), patch.object(release, "candidate", return_value=METADATA), \
                patch.object(release, "registry_record", side_effect=RuntimeError("registry error")), \
                patch.object(release, "output") as output, \
                patch("sys.argv", ["release.py", "prepublish", VERSION, COMMIT, "unused"]):
            with self.assertRaisesRegex(RuntimeError, "registry error"):
                release.main()
            output.assert_not_called()

    def test_manual_crate_requires_matching_packaged_files(self):
        data = b"archive from a different platform"
        files = {"Cargo.toml": "matching hash"}
        expected = {"crate": {"sha256": "different archive hash", "files": files}}
        entry = {"cksum": release.sha256(data)}
        with patch.object(release, "crate_entry", return_value=entry), patch.object(release, "get", return_value=data), \
                patch.object(release, "inspect_archive", return_value=files):
            with self.assertRaisesRegex(RuntimeError, "archive differs"):
                release.registry_record("crate", VERSION, COMMIT, expected)
            record = release.registry_record("crate", VERSION, COMMIT, expected, allow_crate_repack=True)
            self.assertEqual(record["sha256"], release.sha256(data))
        with patch.object(release, "crate_entry", return_value=entry), patch.object(release, "get", return_value=data), \
                patch.object(release, "inspect_archive", return_value={}):
            with self.assertRaisesRegex(RuntimeError, "contents differ"):
                release.registry_record("crate", VERSION, COMMIT, expected, allow_crate_repack=True)

    def test_archive_reader_rejects_duplicate_paths(self):
        with tempfile.TemporaryDirectory() as folder:
            file = Path(folder) / "package.tgz"
            with tarfile.open(file, "w:gz") as archive:
                for content in (b"first", b"second"):
                    entry = tarfile.TarInfo("package/package.json")
                    entry.size = len(content)
                    archive.addfile(entry, io.BytesIO(content))
            with self.assertRaisesRegex(RuntimeError, "duplicate package entry"):
                release.archive_payload(file, "package")


if __name__ == "__main__":
    unittest.main()

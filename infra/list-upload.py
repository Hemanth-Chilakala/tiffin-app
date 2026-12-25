"""Builds the exact tarball `gcloud builds submit --ignore-file=infra/gcloudignore` would upload, lists it,
and exits non-zero if anything private is inside. Run with the Python bundled inside the Cloud SDK:

  "$CLOUDSDK_PYTHON" -I infra/list-upload.py      (see infra/README.md)
"""
import os
import re
import sys
import tarfile
import tempfile

sdk_lib = os.environ.get("CLOUDSDK_LIB")
if not sdk_lib:
    sys.exit("Set CLOUDSDK_LIB to <cloud sdk>/lib")
sys.path[:0] = [sdk_lib, os.path.join(sdk_lib, "third_party")]

from googlecloudsdk.api_lib.cloudbuild import snapshot  # noqa: E402

FORBIDDEN = re.compile(r"^(\.env($|\.(?!example$))|reference/|\.scratch/|\.data/|\.git/|node_modules/|.*\.xlsx$)")

snap = snapshot.Snapshot(".", ignore_file="infra/gcloudignore")
with tempfile.TemporaryDirectory() as tmp:
    path = os.path.join(tmp, "source.tgz")
    snap._MakeTarball(path).close()
    with tarfile.open(path) as tar:
        names = sorted(m.name + ("/" if m.isdir() else "") for m in tar.getmembers())
    size = os.path.getsize(path)

for name in names:
    print(name)
bad = [n for n in names if FORBIDDEN.match(n)]
print(f"\n{len(names)} entries, {size / 1024:.0f} KiB compressed")
if bad:
    print("PRIVATE FILES WOULD BE UPLOADED:", *bad, sep="\n  ")
    sys.exit(1)
print("No private paths in the upload.")

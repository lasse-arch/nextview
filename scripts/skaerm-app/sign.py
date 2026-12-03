#!/usr/bin/env python3
"""Signs the screen app's files the way Tizen Studio does (W3C widget digital signatures):
author-signature.xml (author key) and signature1.xml (distributor key, covers the author signature too).

Usage: sign.py <app dir> <keys dir>
The keys dir holds author.key/author.pem/devca.pem and dist.key/dist.pem/distca.pem. Keys are never committed:
they come from Tizen's public certificate-generator package (see build.sh).
"""
import base64
import hashlib
import os
import subprocess
import sys
from urllib.parse import quote

from lxml import etree

DS = "http://www.w3.org/2000/09/xmldsig#"
DSP = "http://www.w3.org/2009/xmldsig-properties"
SHA256 = "http://www.w3.org/2001/04/xmlenc#sha256"


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode()


def pem_body(path: str) -> str:
    lines = open(path).read().strip().splitlines()
    return "".join(l for l in lines if not l.startswith("-----"))


def sign(app: str, keys: str, name: str, ident: str, role: str, key: str, certs: list, files: list) -> None:
    E = lambda tag, parent=None, **attrs: (etree.SubElement(parent, f"{{{DS}}}{tag}", attrs) if parent is not None
                                           else etree.Element(f"{{{DS}}}{tag}", attrs, nsmap={None: DS}))
    sig = E("Signature", Id=ident)
    si = E("SignedInfo", sig)
    E("CanonicalizationMethod", si, Algorithm="http://www.w3.org/2001/10/xml-exc-c14n#")
    E("SignatureMethod", si, Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256")
    for f in files:
        ref = E("Reference", si, URI=quote(f))
        E("DigestMethod", ref, Algorithm=SHA256)
        E("DigestValue", ref).text = b64(hashlib.sha256(open(os.path.join(app, f), "rb").read()).digest())
    prop_ref = E("Reference", si, URI="#prop")
    tr = E("Transforms", prop_ref)
    E("Transform", tr, Algorithm="http://www.w3.org/2006/12/xml-c14n11")
    E("DigestMethod", prop_ref, Algorithm=SHA256)
    prop_digest = E("DigestValue", prop_ref)
    sv = E("SignatureValue", sig)
    x509 = E("X509Data", E("KeyInfo", sig))
    for c in certs:
        E("X509Certificate", x509).text = pem_body(os.path.join(keys, c))
    obj = E("Object", sig, Id="prop")
    props = etree.SubElement(obj, f"{{{DS}}}SignatureProperties", nsmap={"dsp": DSP})
    for pid, tag, uri in (("profile", "Profile", "http://www.w3.org/ns/widgets-digsig#profile"),
                          ("role", "Role", role), ("identifier", "Identifier", None)):
        sp = etree.SubElement(props, f"{{{DS}}}SignatureProperty", {"Id": pid, "Target": "#" + ident})
        el = etree.SubElement(sp, f"{{{DSP}}}{tag}", {"URI": uri} if uri else {})
        if uri is None:
            el.text = ""

    prop_digest.text = b64(hashlib.sha256(etree.tostring(obj, method="c14n")).digest())
    signed = etree.tostring(si, method="c14n", exclusive=True)
    sv.text = b64(subprocess.run(["openssl", "dgst", "-sha256", "-sign", os.path.join(keys, key)],
                                 input=signed, capture_output=True, check=True).stdout)
    with open(os.path.join(app, name), "wb") as out:
        out.write(etree.tostring(sig, method="c14n"))


def main() -> None:
    app, keys = sys.argv[1], sys.argv[2]
    for old in ("author-signature.xml", "signature1.xml"):
        if os.path.exists(os.path.join(app, old)):
            os.remove(os.path.join(app, old))
    files = sorted(f for f in os.listdir(app) if os.path.isfile(os.path.join(app, f)))
    sign(app, keys, "author-signature.xml", "AuthorSignature", "http://www.w3.org/ns/widgets-digsig#role-author",
         "author.key", ["author.pem", "devca.pem"], files)
    sign(app, keys, "signature1.xml", "DistributorSignature", "http://www.w3.org/ns/widgets-digsig#role-distributor",
         "dist.key", ["dist.pem", "distca.pem"], ["author-signature.xml"] + files)


if __name__ == "__main__":
    main()

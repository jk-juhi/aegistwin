from aegistwin.api.ws import origin_allowed

CFG = {"https://demo.example.org"}


def test_no_origin_header_is_allowed():
    assert origin_allowed(None, "anything", CFG)


def test_configured_origin_is_allowed():
    assert origin_allowed("https://demo.example.org", "127.0.0.1:8000", CFG)


def test_same_origin_is_allowed_even_when_the_public_host_changes():
    assert origin_allowed("https://abc123.app.lhr.life", "abc123.app.lhr.life", CFG)
    assert origin_allowed("http://localhost:7860", "localhost:7860", CFG)
    assert origin_allowed("https://ABC.example.net", "abc.example.net", CFG)


def test_cross_site_origin_is_rejected():
    assert not origin_allowed("https://evil.example.com", "abc123.app.lhr.life", CFG)
    assert not origin_allowed("https://abc123.app.lhr.life.evil.com", "abc123.app.lhr.life", CFG)
    assert not origin_allowed("http://localhost:3000", "localhost:7860", CFG)


def test_hostile_or_malformed_origins_are_rejected():
    assert not origin_allowed("null", "localhost:7860", CFG)
    assert not origin_allowed("file:///etc/passwd", "", CFG)
    assert not origin_allowed("https://x.example.com", None, CFG)
    assert not origin_allowed("ftp://localhost:7860", "localhost:7860", CFG)
    assert not origin_allowed("http://[::1", "localhost", CFG)

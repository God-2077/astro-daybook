"""可选浏览器回归。主题模式 pnpm preview 后，在含 Playwright 和 Chromium 的环境运行
python tests/browser/reading.py http://localhost:4321
"""
import shutil
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def check_reading(page):
    def visit(path):
        page.goto(path, wait_until="domcontentloaded")
        page.evaluate("document.fonts.ready")

    visit("/")
    ref = page.locator('[id$="-user-content-fnref-fat-fish"]')
    note = page.locator('[id$="-user-content-fn-fat-fish"]')
    ref.focus()
    page.keyboard.press("Tab")
    assert not note.evaluate("e => e.contains(document.activeElement)")
    ref.press("Enter")
    expect(note).to_be_in_viewport()
    assert not note.evaluate("e => e.closest('.is-collapsed')")
    page.reload()
    expect(note).to_be_in_viewport()
    assert not note.evaluate("e => e.closest('.is-collapsed')")

    visit("/page/2")
    toggle = page.locator('.a-entry:has([href$="11-01-long"]) .a-fold-toggle')
    toggle.click()
    toggle.evaluate("e => e.scrollIntoView({block:'center'})")
    y = toggle.bounding_box()["y"]
    toggle.click()
    expect(toggle).to_be_in_viewport()
    assert abs(toggle.bounding_box()["y"] - y) < 2

    visit("/archives")
    page.locator("[data-arc-mode=diary]").click()
    entry = page.locator("#a-arc-diary .a-arc-entry").nth(9)
    entry.evaluate("e => e.scrollIntoView({block:'center'})")
    y = page.evaluate("scrollY")
    entry.click()
    page.wait_for_url("**/daily/**")
    page.go_back()
    expect(entry).to_be_visible()
    page.wait_for_function("y => Math.abs(scrollY - y) < 2", arg=y)
    month = page.locator("a.a-heat-cell").first
    anchor = month.get_attribute("href")
    month.click()
    expect(page.locator("#a-arc-diary " + anchor)).to_be_in_viewport()

    visit("/posts")
    title = page.locator(".a-pagehead h1")
    meta = page.locator(".a-pagehead-meta")
    for element in (title, meta):
        assert element.evaluate("e => e.offsetHeight <= Math.ceil(parseFloat(getComputedStyle(e).lineHeight))")
    assert meta.bounding_box()["y"] >= title.bounding_box()["y"] + title.bounding_box()["height"]


def check_images(page):
    pattern = "https://dummyimage.com/**"
    page.route(pattern, lambda route: route.abort())
    page.goto("/post/image-layout")
    button = page.locator(".a-image-retry").first
    expect(button).to_contain_text("重试")
    with page.expect_event("requestfailed", lambda r: "dummyimage.com" in r.url):
        button.press("Enter")
    expect(button).to_contain_text("重试")
    expect(page.locator(".lg-on")).to_have_count(0)

    # 以本地示例图模拟恢复，其他已失败的图不应出现在缩略图中。
    page.unroute(pattern)
    image = Path("public/images/BV1tUxy6BEGV.webp")
    page.route(pattern, lambda route: route.fulfill(path=image))
    button.click()
    photo = page.locator(".a-frame.is-loaded img.a-img").first
    expect(photo).to_be_visible()
    photo.press("Enter")
    expect(page.locator(".lg-on")).to_have_count(1)
    count = page.locator(".a-prose img.a-img").count()
    failed = page.locator(".a-frame.is-error").count()
    assert failed > 0
    expect(page.locator(".lg-counter-all")).to_have_text(str(count - failed))
    page.keyboard.press("Escape")
    expect(photo).to_be_focused()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
    page = browser.new_page(base_url=sys.argv[1], viewport={"width": 320, "height": 640})
    check_reading(page)
    check_images(page)
    browser.close()

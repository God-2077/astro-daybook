"""可选浏览器回归。主题模式 pnpm preview 后，在含 Playwright 和 Chromium 的环境运行
python tests/browser/reading.py http://localhost:4321
"""
import shutil
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def check_navigation(page):
    page.goto("/")
    toggle = page.locator("#a-drawer-toggle")
    drawer = page.locator("#a-drawer")
    close = page.locator("#a-drawer-close")
    toggle.click()
    expect(close).to_be_focused()
    y = page.evaluate("scrollY")
    page.keyboard.press("Shift+Tab")
    expect(drawer.locator("a, button").last).to_be_focused()
    page.keyboard.press("Tab")
    expect(close).to_be_focused()
    assert page.evaluate("scrollY") == y
    page.keyboard.press("Escape")
    expect(toggle).to_be_focused()

    toggle.click()
    group = drawer.locator("[data-drawer-group]").first
    group.click()
    page.set_viewport_size({"width": 1024, "height": 640})
    expect(toggle).to_have_attribute("aria-expanded", "false")
    expect(group).to_have_attribute("aria-expanded", "false")
    expect(drawer).to_have_attribute("hidden", "")
    page.mouse.wheel(0, 400)
    page.wait_for_function("scrollY > 0")
    page.evaluate("scrollTo(0, 0)")
    button = page.locator("[data-menu-btn]").first
    button.click()
    page.keyboard.press("Tab")
    expect(page.locator(".a-subnav:visible a").first).to_be_focused()
    page.keyboard.press("Escape")
    expect(button).to_be_focused()
    expect(button).to_have_attribute("aria-expanded", "false")
    page.set_viewport_size({"width": 320, "height": 640})


def check_diary_spacing(page):
    page.goto("/")
    page.evaluate("document.fonts.ready")
    entry = page.locator('.a-entry:has([href$="11-13-pin"])')
    body = entry.locator(".a-entry-text")
    more = entry.locator(".a-entry-more")
    toggle = entry.locator(".a-fold-toggle")
    for width, lines in [(1440, 6), (375, 5)]:
        page.set_viewport_size({"width": width, "height": 800})
        body.evaluate("el => el.innerHTML = '<p>一行日记</p>'")
        expect(toggle).to_be_hidden()
        first = body.locator("p").first.bounding_box()
        gap = more.bounding_box()["y"] - first["y"] - first["height"]

        # 让折叠边界落在两段之间，最后一段的下方应与短日记留白相同。
        body.evaluate("el => el.innerHTML = '<p>一行日记</p>'.repeat(8)")
        expect(toggle).to_be_visible()
        last = body.locator("p").nth(lines - 1).bounding_box()
        assert abs(more.bounding_box()["y"] - last["y"] - last["height"] - gap) < 1
        assert toggle.bounding_box()["height"] == more.bounding_box()["height"]
    page.set_viewport_size({"width": 320, "height": 640})


def check_reading(page):
    def visit(path):
        page.goto(path, wait_until="domcontentloaded")
        page.evaluate("document.fonts.ready")

    visit("/")
    ref = page.locator('[id$="-user-content-fnref-fat-fish"]')
    note = page.locator('[id$="-user-content-fn-fat-fish"]')
    assert note.evaluate("""el => {
        const style = getComputedStyle(el.closest('.a-footnotes'));
        return parseFloat(style.marginTop) < parseFloat(style.lineHeight);
    }""")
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
    more = page.locator('.a-entry-more[href$="11-01-long"]')
    more.evaluate("e => e.scrollIntoView({block:'center'})")
    origin = more.bounding_box()["y"]
    more.click()
    page.wait_for_url("**/daily/**")
    page.go_back()
    expect(toggle).to_have_attribute("aria-expanded", "true")
    # 等待返回动画结束，避免 Playwright 在切页中滚动按钮再点击。
    page.wait_for_function("!document.activeViewTransition")
    expect(more).to_be_in_viewport()
    assert abs(more.bounding_box()["y"] - origin) < 2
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
    check_navigation(page)
    check_diary_spacing(page)
    check_reading(page)
    check_images(page)
    browser.close()

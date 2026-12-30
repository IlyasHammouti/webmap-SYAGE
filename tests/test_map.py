"""Tests fonctionnels locaux, sans dépendance aux fournisseurs de cartes."""
import json
import shutil
import unittest
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright


class MapTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        root = Path(__file__).resolve().parents[1]
        handler = partial(SimpleHTTPRequestHandler, directory=root)
        server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        Thread(target=server.serve_forever, daemon=True).start()
        cls.addClassCleanup(server.server_close)
        cls.addClassCleanup(server.shutdown)
        cls.url = f"http://127.0.0.1:{server.server_port}/"
        playwright = sync_playwright().start()
        cls.addClassCleanup(playwright.stop)
        cls.browser = playwright.chromium.launch(executable_path=shutil.which("chromium"))
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = self.browser.new_page()
        self.addCleanup(self.page.close)
        self.page.route("https://**/*", lambda route: route.abort())
        self.page.goto(self.url)
        self.page.set_default_timeout(4000)

    def export(self):
        with self.page.expect_download() as download:
            self.page.click("#export")
        return json.loads(download.value.path().read_text(encoding="utf-8"))["features"]

    def test_drag_save_and_restore(self):
        page = self.page
        original = self.export()
        self.assertEqual(len(original), 220)
        self.assertEqual(len({f["id"] for f in original}), 220)
        page.click("#edit")
        self.assertTrue(page.is_disabled("#save"))

        # Un marqueur rouge visible, non masqué par un voisin ni par les commandes.
        x, y = page.evaluate("""() => {
          for (const dot of document.querySelectorAll('.observation.invasive')) {
            const { x, y, width, height } = dot.getBoundingClientRect();
            const cx = x + width / 2, cy = y + height / 2;
            if (document.elementFromPoint(cx, cy) === dot) return [cx, cy];
          }
        }""")

        def drag():
            page.mouse.move(x, y)
            page.mouse.down()
            page.mouse.move(x + 54, y - 10, steps=8)
            page.mouse.up()
            self.assertTrue(page.is_enabled("#save"))

        drag()
        page.click("#undo-move")
        self.assertTrue(page.is_disabled("#save"))
        drag()
        page.click("#cancel")
        self.assertEqual(self.export(), original)
        page.click("#edit")
        drag()
        page.click("#save")
        page.reload()
        updated = self.export()
        changes = [(a, b) for a, b in zip(original, updated) if a != b]
        self.assertEqual(len(changes), 1)
        old, new = changes[0]
        self.assertEqual(new["id"], old["id"])
        self.assertEqual(new["properties"], old["properties"])
        self.assertTrue(new["properties"]["invasive"])
        lng, lat = new["geometry"]["coordinates"]
        self.assertGreater(lng, old["geometry"]["coordinates"][0])
        self.assertGreater(lat, old["geometry"]["coordinates"][1])
        page.mouse.click(x + 54, y - 10)
        page.get_by_text("Rétablir la position initiale").click()
        page.click("#save")
        self.assertEqual(self.export(), original)

    def test_move_group(self):
        page = self.page
        self.assertEqual(page.inner_text(".brand"), "DYNARISK")
        original = self.export()
        page.click("#edit")
        # Choisir deux points accessibles à la souris et éloignés l’un de l’autre.
        first, second = page.evaluate("""() => {
          const hits = [];
          for (const dot of document.querySelectorAll('.observation')) {
            const rect = dot.getBoundingClientRect();
            const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
            if (document.elementFromPoint(x, y) !== dot) continue;
            if (hits.length && Math.hypot(x - hits[0][0], y - hits[0][1]) < 90) continue;
            hits.push([x, y]);
            if (hits.length === 2) return hits;
          }
        }""")
        page.mouse.click(*first)
        page.mouse.click(*second)
        self.assertEqual(page.locator(".observation.selected").count(), 2)
        page.mouse.click(*second)
        self.assertEqual(page.locator(".observation.selected").count(), 1)
        page.mouse.click(*second)

        def drag_group():
            page.mouse.move(*first)
            page.mouse.down()
            page.mouse.move(first[0] + 45, first[1] - 25, steps=8)
            page.mouse.up()
            self.assertEqual(page.locator(".observation.changed").count(), 2)

        drag_group()
        page.click("#undo-move")
        self.assertTrue(page.is_disabled("#save"))
        self.assertEqual(page.locator(".observation.changed").count(), 0)
        drag_group()
        page.click("#deselect")
        self.assertEqual(page.locator(".observation.selected").count(), 0)
        page.click("#save")
        page.reload()
        updated = self.export()
        changes = [(a, b) for a, b in zip(original, updated) if a != b]
        self.assertEqual(len(changes), 2)
        # Même translation en coordonnées projetées pour les deux observations.
        offsets = page.evaluate("""pairs => pairs.map(([a, b]) => {
          const project = f => map.project([...f.geometry.coordinates].reverse());
          return project(b).subtract(project(a));
        })""", changes)
        for axis in ("x", "y"):
            self.assertAlmostEqual(offsets[0][axis], offsets[1][axis], places=5)

    def test_box_selection_and_keyboard(self):
        page = self.page
        page.click("#edit")
        page.click("#box-mode")
        page.mouse.move(1100, 605)
        page.mouse.down()
        page.mouse.move(470, 135, steps=5)
        page.mouse.up()
        selected = page.locator(".observation.selected")
        self.assertGreater(selected.count(), 30)
        self.assertTrue(page.is_hidden("#selection-area"))
        page.uncheck("#points")
        self.assertGreater(selected.count(), 1)
        self.assertEqual(selected.count(), page.locator(".invasive.selected").count())
        page.check("#points")
        selected.first.focus()
        page.keyboard.press("ArrowRight")
        self.assertEqual(page.locator(".observation.changed").count(), selected.count())
        page.keyboard.press("Escape")
        self.assertEqual(selected.count(), 0)
        page.keyboard.press("Control+z")
        self.assertTrue(page.is_disabled("#save"))
        page.click("#cancel")
        self.assertEqual(page.locator(".observation.selected").count(), 0)

    def test_filter_and_layers(self):
        page = self.page
        page.wait_for_selector(".leaflet-backup-pane img")
        page.fill("#query", "laurier cerise")
        page.press("#query", "Enter")
        self.assertEqual(page.locator(".observation").count(), 15)
        self.assertEqual(page.locator(".leaflet-surfaces-pane path").count(), 6)
        page.click("#clear")
        page.uncheck("#points")
        self.assertEqual(page.locator(".observation").count(), 30)
        page.uncheck("#invasive")
        self.assertEqual(page.locator(".observation").count(), 0)
        page.check("#points")
        self.assertEqual(page.locator(".observation").count(), 220)
        self.assertEqual(page.locator(".leaflet-surfaces-pane path").count(), 66)


if __name__ == "__main__":
    unittest.main()

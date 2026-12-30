import unittest
from unittest.mock import patch
import server


class ResearchTests(unittest.TestCase):
    def call(self, kind, ids=None, **kw):
        return server.query({'market': 'US', 'kind': kind, 'ids': ids or ['B000000001'], **kw})

    def test_fields(self):
        with patch.object(server.client, 'request', return_value={}) as req:
            self.call('base', ['B000000001']*2)
            name, args = req.call_args.args
            self.assertEqual(name, 'asin_list')
            self.assertEqual(len(args['asins']), 1)
            self.assertIn('amzUnit', args['includeFields'])
            self.call('words', cursor=2950)
            self.assertEqual(req.call_args.args[1]['page'], {'cursor': 2950, 'size': 50})
            with self.assertRaises(ValueError):
                self.call('words', cursor=3000)
            with self.assertRaises(ValueError):
                self.call('base', ['B000000001']*41)
            with self.assertRaises(ValueError):
                self.call('external_call')

    def test_keyword_prices(self):
        with patch.object(server.client, 'request', return_value={}) as req:
            self.call('words')
            self.assertTrue({'bid', 'ppc'} <= set(req.call_args.args[1]['includeFields']))
            server.query({'kind': 'bids', 'market': 'US', 'keywords': ['lamp', 'lamp']})
            req.assert_called_with('keyword_batch_info', {'marketplace': 'US', 'keywords': ['lamp']})
            for words in [[], ['lamp'] * 21, [' '], [None]]:
                with self.assertRaises(ValueError):
                    self.call('bids', keywords=words)

    def test_sales_requires_full_parent_coverage(self):
        daily = [{'date': f'2026-11-{i+1:02}', 'predictedSales': i} for i in range(30)]
        with patch.object(server.client, 'request', return_value={'daily': daily, 'asin': 'B000000001'}):
            self.assertEqual(self.call('parent')['total30'], 435)
            self.assertIsNone(self.call('parent', ['B000000002'])['total30'])
            daily[0]['predictedSales'] = None
            self.assertIsNone(self.call('parent')['total30'])

    def test_response(self):
        result = {'content': [{'text': '{"items":[]}'}, {'text': '{"billing":{"chargedUnits":0}}'}]}
        self.assertEqual(server.unpack(result)['billing']['chargedUnits'], 0)
        with self.assertRaises(server.ToolError):
            server.unpack({**result, 'isError': True})
        self.assertEqual(server.unpack({'structuredContent': {'items': []}}), {'items': []})

    def test_history_roundtrip(self):
        old = server.HISTORY_DIR
        import tempfile
        from pathlib import Path
        server.HISTORY_DIR = Path(tempfile.mkdtemp())
        try:
            saved = server.save_history({'title': '测试研究', 'market': 'US', 'charged': 3, 'items': [{'asin': 'B000000001'}]})
            self.assertEqual(saved['itemCount'], 1)
            self.assertEqual(server.load_history(saved['id'])['items'][0]['asin'], 'B000000001')
            self.assertEqual(server.list_history()[0]['title'], '测试研究')
            server.delete_history(saved['id'])
            with self.assertRaises(FileNotFoundError): server.load_history(saved['id'])
        finally:
            server.HISTORY_DIR = old


if __name__ == '__main__':
    unittest.main()

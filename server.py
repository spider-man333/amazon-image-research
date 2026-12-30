"""Loopback-only API: no user-specified URLs or generic MCP proxy."""
import json
import os
import re
import socket
import threading
import time
import urllib.error
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
HISTORY_DIR = ROOT / 'data' / 'history'
HISTORY_DIR.mkdir(parents=True, exist_ok=True)
HISTORY_ID = re.compile(r'^[0-9a-f]{12,64}$')
HOST = '127.0.0.1:18765'
URL = 'https://mcp.sellersprite.com/v2/mcp'
MARKETS = 'US UK CA DE FR IT ES JP AU MX BR AE IN'.split()
BASIC = 'asin title brand parent imageUrl availableDate price currency monthlySales monthlySalesScope amzUnit amzUnitDate'.split()
WORDS = 'keyword trafficShare trafficWordTypes searchVolume purchases purchaseRate bestRank bestAdRank bid ppc products spr searchesRank'.split()
TOOLS = {'asin_list', 'asin_sales_trend', 'asin_prediction_sales', 'asin_coreKeyword_trend', 'keyword_asin_list', 'keyword_aba_list'}


def key():
    if os.getenv('SELLERSPRITE_KEY'):
        return os.environ['SELLERSPRITE_KEY'].strip()
    path = ROOT / '.env'
    if path.is_file():
        for line in path.read_text(encoding='utf-8-sig').splitlines():
            if line.startswith('SELLERSPRITE_KEY='):
                return line.split('=', 1)[1].strip().strip('"\'')
    raise RuntimeError('未配置 SELLERSPRITE_KEY')


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


class ToolError(RuntimeError):
    def __init__(self, message, billing=None):
        super().__init__(message)
        self.billing = billing or {}


def unpack(result):
    data = result.get('structuredContent') or {}
    if not data or result.get('isError'):
        for block in result.get('content', []):
            try:
                obj = json.loads(block.get('text', ''))
            except ValueError:
                continue
            if isinstance(obj, dict):
                data.update(obj)
    if result.get('isError') or data.get('error') or not data:
        error = data.get('error') or {}
        msg = error.get('message') or error.get('code') if isinstance(error, dict) else str(error)
        raise ToolError(msg or '卖家精灵未返回有效结果', data.get('billing'))
    return data


class Client:
    def __init__(self):
        self.session = None
        self.lock = threading.Lock()
        self.http = urllib.request.build_opener(NoRedirect)
        self.seq = 0
        self.tools = set()
        self.last = 0

    def rpc(self, method, params, notify=False):
        self.seq += 1
        body = dict(jsonrpc='2.0', method=method, params=params)
        if not notify:
            body['id'] = self.seq
        headers = {'secret-key': key(), 'Content-Type': 'application/json',
                   'Accept': 'application/json, text/event-stream'}
        if self.session:
            headers['Mcp-Session-Id'] = self.session
            headers['MCP-Protocol-Version'] = '2025-03-26'
        req = urllib.request.Request(URL, json.dumps(body).encode(), headers)
        with self.http.open(req, timeout=75) as resp:
            self.session = resp.headers.get('Mcp-Session-Id', self.session)
            if notify:
                return
            if resp.headers.get_content_type() == 'text/event-stream':
                msg = {}
                for line in resp:
                    if line.startswith(b'data:'):
                        msg = json.loads(line[5:])
                        if msg.get('id') == self.seq:
                            break
            else:
                msg = json.load(resp)
        if msg.get('id') != self.seq or 'result' not in msg:
            raise RuntimeError(msg.get('error', {}).get('message', 'MCP 响应不完整'))
        self.last = time.monotonic()
        return msg['result']

    def connect(self):
        self.session = None
        self.tools.clear()
        self.rpc('initialize', dict(protocolVersion='2025-03-26', capabilities={},
                                    clientInfo=dict(name='local-research', version='1.0')))
        self.rpc('notifications/initialized', {}, True)
        listing = self.rpc('tools/list', {})
        self.tools = {t['name'] for t in listing['tools']}
        if not self.tools:
            raise RuntimeError('卖家精灵未返回可用工具')

    def request(self, tool=None, args=None):
        with self.lock:
            if not self.tools or time.monotonic() - self.last > 180 or not tool:
                self.connect()
            if not tool:
                return {'count': len(self.tools), 'missing': sorted(TOOLS - self.tools)}
            if tool not in self.tools:
                raise RuntimeError('当前账号未提供 ' + tool)
            try:
                result = self.rpc('tools/call', dict(name=tool, arguments=args))
            except urllib.error.HTTPError as exc:
                self.tools.clear()
                if exc.code != 404:
                    raise
                # Unknown session; the request was rejected before dispatch.
                self.connect()
                result = self.rpc('tools/call', dict(name=tool, arguments=args))
            return unpack(result)


client = Client()


def _history_file(history_id):
    if not isinstance(history_id, str) or not HISTORY_ID.fullmatch(history_id):
        raise ValueError('历史记录编号错误')
    return HISTORY_DIR / f'{history_id}.json'

def list_history():
    rows = []
    for path in HISTORY_DIR.glob('*.json'):
        try:
            record = json.loads(path.read_text(encoding='utf-8'))
            rows.append({
                'id': record.get('id', path.stem),
                'title': record.get('title') or '未命名研究',
                'market': record.get('market'),
                'createdAt': record.get('createdAt'),
                'updatedAt': record.get('updatedAt'),
                'itemCount': len(record.get('items') or []),
                'charged': record.get('charged'),
            })
        except (OSError, ValueError, TypeError):
            continue
    rows.sort(key=lambda row: row.get('updatedAt') or row.get('createdAt') or '', reverse=True)
    return rows

def save_history(payload):
    if not isinstance(payload, dict):
        raise ValueError('历史记录格式错误')
    items = payload.get('items')
    if not isinstance(items, list) or not items or len(items) > 500:
        raise ValueError('历史记录商品数量错误')
    history_id = payload.get('id') or uuid.uuid4().hex
    path = _history_file(history_id)
    now = time.strftime('%Y-%m-%dT%H:%M:%S%z')
    record = {
        'id': history_id,
        'title': str(payload.get('title') or '商品研究')[:160],
        'market': payload.get('market') if payload.get('market') in MARKETS else 'US',
        'createdAt': str(payload.get('createdAt') or now),
        'updatedAt': now,
        'charged': payload.get('charged'),
        'remaining': payload.get('remaining'),
        'items': items,
    }
    temporary = path.with_suffix('.tmp')
    data = json.dumps(record, ensure_ascii=False, separators=(',', ':'))
    if len(data.encode('utf-8')) > 20 * 1024 * 1024:
        raise ValueError('历史记录过大')
    temporary.write_text(data, encoding='utf-8')
    os.replace(temporary, path)
    return {'id': history_id, 'title': record['title'], 'updatedAt': now, 'itemCount': len(items)}

def load_history(history_id):
    path = _history_file(history_id)
    if not path.is_file():
        raise FileNotFoundError('历史记录不存在')
    return json.loads(path.read_text(encoding='utf-8'))

def delete_history(history_id):
    path = _history_file(history_id)
    if not path.is_file():
        raise FileNotFoundError('历史记录不存在')
    path.unlink()


def query(payload):
    market = payload.get('market')
    ids = payload.get('ids')
    kind = payload.get('kind')
    if market not in MARKETS:
        raise ValueError('站点错误')
    if kind == 'bids':
        keywords = payload.get('keywords')
        if not isinstance(keywords, list) or not 1 <= len(keywords) <= 20 or not all(
                isinstance(word, str) and 0 < len(word.strip()) <= 200 for word in keywords):
            raise ValueError('每批限 1 到 20 个关键词')
        return client.request('keyword_batch_info', {
            'marketplace': market, 'keywords': list(dict.fromkeys(w.strip() for w in keywords))})
    if not isinstance(ids, list) or not 1 <= len(ids) <= 40:
        raise ValueError('站点或 ASIN 数量错误')
    if not all(isinstance(i, str) and re.fullmatch('B[0-9A-Z]{9}', i) for i in ids):
        raise ValueError('ASIN 必须是 10 位字母数字')
    args = {'marketplace': market}
    if kind == 'base':
        args.update(asins=list(dict.fromkeys(ids)), page={'cursor': 0, 'size': 100}, includeFields=BASIC)
        return client.request('asin_list', args)
    if len(ids) != 1:
        raise ValueError('请逐个 ASIN 分析')
    if kind in ('words', 'aba'):
        cursor = payload.get('cursor', 0)
        if type(cursor) is not int or not 0 <= cursor < 3000:
            raise ValueError('超出反查分页范围')
        args.update(asins=ids, page={'cursor': cursor, 'size': min(100, 3000 - cursor)})
        if kind == 'words':
            args.update(dataRange='LAST_30_DAYS', orderField='trafficShare', orderDesc=True, includeFields=WORDS)
            return client.request('keyword_asin_list', args)
        args['dateType'] = 'MONTH'
        return client.request('keyword_aba_list', args)
    args['asin'] = ids[0]
    if kind == 'sales':
        args['metrics'] = ['parentSales', 'childSales']
        return client.request('asin_sales_trend', args)
    if kind == 'search':
        args['topN'] = 5
        return client.request('asin_coreKeyword_trend', args)
    if kind == 'parent':
        args['days'] = 30
        data = client.request('asin_prediction_sales', args)
        valid = {d['date']: d['predictedSales'] for d in data.get('daily', [])
                 if d.get('date') and isinstance(d.get('predictedSales'), (int, float)) and d['predictedSales'] >= 0}
        data['coverage'] = len(valid)
        data['total30'] = sum(valid.values()) if len(valid) == 30 and data.get('asin', ids[0]) == ids[0] else None
        return data
    raise ValueError('未知查询')


class Handler(BaseHTTPRequestHandler):
    def reply(self, code, data, mime='application/json'):
        if not isinstance(data, bytes):
            data = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type', mime + '; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('Content-Security-Policy', "default-src 'self'; img-src 'self' blob: data: https://*.media-amazon.com https://*.ssl-images-amazon.com https://*.amazon.com https://*.sellersprite.com; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = urlsplit(self.path).path
        if self.headers.get('Host') != HOST:
            return self.reply(404, {})
        try:
            if path == '/api/history':
                return self.reply(200, {'items': list_history()})
            if path.startswith('/api/history/'):
                return self.reply(200, load_history(path.rsplit('/', 1)[1]))
            files = {'/': ('index.html', 'text/html'), '/app.js': ('app.js', 'text/javascript'),
                     '/style.css': ('style.css', 'text/css')}
            if path not in files:
                return self.reply(404, {})
            name, mime = files[path]
            self.reply(200, (ROOT / name).read_bytes(), mime)
        except FileNotFoundError as exc:
            self.reply(404, {'error': str(exc)})
        except ValueError as exc:
            self.reply(400, {'error': str(exc)})

    def do_DELETE(self):
        if (self.headers.get('Host') != HOST or self.headers.get('Origin') != 'http://' + HOST):
            return self.reply(403, {'error': '仅接受本地页面请求'})
        try:
            path = urlsplit(self.path).path
            if not path.startswith('/api/history/'):
                return self.reply(404, {})
            delete_history(path.rsplit('/', 1)[1])
            self.reply(200, {'ok': True})
        except FileNotFoundError as exc:
            self.reply(404, {'error': str(exc)})
        except ValueError as exc:
            self.reply(400, {'error': str(exc)})

    def do_POST(self):
        if (self.headers.get('Host') != HOST or self.headers.get('Origin') != 'http://' + HOST
                or self.headers.get_content_type() != 'application/json'):
            return self.reply(403, {'error': '仅接受本地页面请求'})
        try:
            size = int(self.headers.get('Content-Length', '0'))
            limit = 20 * 1024 * 1024 if self.path == '/api/history' else 8192
            if not 0 < size <= limit:
                raise ValueError('请求大小不合法')
            payload = json.loads(self.rfile.read(size))
            if not isinstance(payload, dict):
                raise ValueError('请求格式错误')
            if self.path == '/api/health':
                data = client.request()
            elif self.path == '/api/history':
                data = save_history(payload)
            elif self.path == '/api/query':
                data = query(payload)
            else:
                return self.reply(404, {})
        except ToolError as exc:
            return self.reply(502, {'error': str(exc)[:250], 'billing': exc.billing})
        except urllib.error.HTTPError as exc:
            return self.reply(502, {'error': '卖家精灵 HTTP ' + str(exc.code)})
        except ValueError:
            return self.reply(400, {'error': '参数错误或响应解析失败'})
        except (OSError, RuntimeError, KeyError, TypeError):
            return self.reply(502, {'error': 'MCP 连接或响应异常，请检查网络、密钥和工具权限'})
        self.reply(200, data)


class LocalServer(ThreadingHTTPServer):
    allow_reuse_address = False

    def server_bind(self):
        if os.name == 'nt':
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


if __name__ == '__main__':
    with LocalServer(('127.0.0.1', 18765), Handler) as server:
        print('http://' + HOST, flush=True)
        server.serve_forever()

import http from 'node:http';
import net from 'node:net';
import { promises as fs } from 'node:fs';
import path from 'node:path';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] || 'application/octet-stream';
}

function normalizePath(requestPath) {
  const decoded = decodeURIComponent(requestPath);
  return decoded.split('?')[0].split('#')[0];
}

async function isPortInUse(host, port) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;

    const finish = (value) => {
      if (settled) {
        return;
      }
      settled = true;
      socket.destroy();
      resolve(value);
    };

    socket.setTimeout(200);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', (error) => {
      if (error.code === 'ECONNREFUSED' || error.code === 'EHOSTUNREACH') {
        finish(false);
        return;
      }
      finish(true);
    });

    socket.connect(port, host);
  });
}

export async function startStaticServer(rootDir, { host = '127.0.0.1', port = 3000 } = {}) {
  const absoluteRoot = path.resolve(rootDir);

  const server = http.createServer(async (req, res) => {
    try {
      const reqPath = normalizePath(req.url || '/');
      const relativePath = reqPath === '/' ? '/index.html' : reqPath;
      const candidate = path.resolve(absoluteRoot, `.${relativePath}`);

      if (!candidate.startsWith(absoluteRoot)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      let target = candidate;
      const stat = await fs.stat(target).catch(() => null);
      if (stat?.isDirectory()) {
        target = path.join(target, 'index.html');
      }

      const content = await fs.readFile(target);
      res.writeHead(200, {
        'Content-Type': getMimeType(target),
        'Cache-Control': 'no-store',
      });
      res.end(content);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
    }
  });

  const actualPort = await new Promise((resolve, reject) => {
    const tryPort = async (nextPort) => {
      const occupied = await isPortInUse(host, nextPort);
      if (occupied) {
        await tryPort(nextPort + 1);
        return;
      }

      const onError = (error) => {
        server.off('error', onError);
        if (error.code === 'EADDRINUSE') {
          void tryPort(nextPort + 1);
        } else {
          reject(error);
        }
      };

      server.once('error', onError);
      server.listen({ port: nextPort, host, exclusive: true }, () => {
        server.off('error', onError);
        resolve(nextPort);
      });
    };

    void tryPort(port);
  });

  return {
    host,
    port: actualPort,
    url: `http://${host}:${actualPort}`,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      }),
    server,
  };
}

export async function waitForServerExit(serverHandle, timeoutMs = 10 * 60 * 1000) {
  await new Promise((resolve) => {
    let finished = false;

    const complete = async () => {
      if (finished) {
        return;
      }
      finished = true;
      await serverHandle.close().catch(() => {});
      process.off('SIGINT', onSigInt);
      process.off('SIGTERM', onSigTerm);
      resolve();
    };

    const onSigInt = async () => {
      await complete();
    };
    const onSigTerm = async () => {
      await complete();
    };

    process.once('SIGINT', onSigInt);
    process.once('SIGTERM', onSigTerm);

    setTimeout(() => {
      void complete();
    }, timeoutMs).unref();
  });
}

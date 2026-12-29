import os from 'node:os';
import { config } from './config.js';

const VIRTUAL_IFACE_RE =
  /\b(wsl|docker|vethernet|virtualbox|vbox|vmware|hyper-v|hyperv|loopback|tailscale|zerotier|hamachi|bluetooth|tun|tap|br-|virbr|podman|npcap)\b/i;

const PREFERRED_IFACE_RE = /\b(wi-?fi|wlan|wireless|ethernet|eth|en0|en1)\b/i;

function isPrivateLanIpv4(ip) {
  if (!ip || typeof ip !== 'string') return false;
  if (ip.startsWith('127.') || ip.startsWith('169.254.')) return false;
  if (ip.startsWith('192.168.')) return true;
  if (ip.startsWith('10.')) return true;
  const parts = ip.split('.').map(Number);
  if (parts.length === 4 && parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  return false;
}

export function isLocalOrPrivateHost(hostname = '') {
  const clean = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!clean) return true;
  if (clean === 'localhost' || clean === '127.0.0.1' || clean === '::1') return true;
  return isPrivateLanIpv4(clean);
}

function scoreInterface(ifaceName, ip) {
  let score = 0;
  const isVirtual = VIRTUAL_IFACE_RE.test(ifaceName);
  if (isVirtual) score -= 100;
  if (PREFERRED_IFACE_RE.test(ifaceName)) score += 30;
  if (/\b(wi-?fi|wlan|wireless)\b/i.test(ifaceName)) score += 10;
  if (ip.startsWith('192.168.')) score += 20;
  else if (ip.startsWith('10.')) score += 15;
  else if (ip.startsWith('172.')) {
    // 172.16-31 often includes Docker/WSL/Hyper-V switches unless clearly Wi-Fi/Ethernet
    score += isVirtual ? -10 : 5;
  }
  return { score, isVirtual };
}

export function getLanAddresses(port = config.port) {
  const interfaces = os.networkInterfaces();
  const seen = new Set();
  const candidates = [];

  for (const [ifaceName, addrs] of Object.entries(interfaces)) {
    if (!Array.isArray(addrs)) continue;
    for (const addr of addrs) {
      const family = addr?.family;
      if ((family !== 'IPv4' && family !== 4) || addr.internal) continue;
      const ip = addr.address;
      if (!isPrivateLanIpv4(ip) || seen.has(ip)) continue;
      seen.add(ip);
      const { score, isVirtual } = scoreInterface(ifaceName, ip);
      candidates.push({
        ip,
        iface: ifaceName,
        label: isVirtual ? `${ifaceName} (${ip}) · virtual` : `${ifaceName} (${ip})`,
        baseUrl: `http://${ip}:${port}`,
        isVirtual,
        score,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score || a.ip.localeCompare(b.ip));
  return candidates;
}

export function buildCaptureSessionUrls(req, token) {
  const port = config.port;
  const lanList = getLanAddresses(port).map((entry) => ({
    ip: entry.ip,
    iface: entry.iface,
    label: entry.label,
    isVirtual: entry.isVirtual,
    url: `${entry.baseUrl}/capture/${token}`,
  }));

  const forwardedProto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
  const proto = forwardedProto || req?.protocol || 'http';
  const hostHeader = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').split(',')[0].trim();
  const hostname = hostHeader.split(':')[0];

  // If deployed publicly over HTTPS (e.g. reverse proxy), prefer the public HTTPS origin automatically
  if (proto === 'https' && hostHeader && !isLocalOrPrivateHost(hostname)) {
    const publicUrl = `https://${hostHeader}/capture/${token}`;
    return {
      recommendedUrl: publicUrl,
      lanUrls: [
        {
          ip: hostHeader,
          iface: 'Public HTTPS',
          label: `${hostHeader} (HTTPS)`,
          isVirtual: false,
          url: publicUrl,
        },
        ...lanList,
      ],
    };
  }

  const fallbackLocal = `http://localhost:${port}/capture/${token}`;
  return {
    recommendedUrl: lanList[0]?.url || fallbackLocal,
    lanUrls: lanList.length > 0 ? lanList : [{ ip: 'localhost', iface: 'Local', label: `localhost:${port}`, isVirtual: false, url: fallbackLocal }],
  };
}

<?php
// Consent log for reduktor22.ru (152-FZ art. 9 p. 3: the operator proves consent).
// Stores only: random receipt id, action, consent text version + hash, server UTC time. No IP, name, e-mail or request content.
// Log lives outside the web root: <site>/privacy-log/YYYY-MM.jsonl (site = three levels above htdocs/www/api).
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function out(int $code, array $body): void {
    http_response_code($code);
    echo json_encode($body);
    exit;
}

$allowedOrigins = ['https://reduktor22.ru'];
if (getenv('RR_PRIVACY_TEST_ORIGIN')) $allowedOrigins[] = getenv('RR_PRIVACY_TEST_ORIGIN'); // local tests only

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') out(405, ['ok' => false]);
if (!in_array($_SERVER['HTTP_ORIGIN'] ?? '', $allowedOrigins, true)) out(403, ['ok' => false]);
if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) out(415, ['ok' => false]);

$raw = file_get_contents('php://input', false, null, 0, 513);
if ($raw === false || strlen($raw) > 512) out(413, ['ok' => false]);
$d = json_decode($raw, true);
if (!is_array($d) || array_keys($d) !== ['action', 'consentVersion', 'textHash']) out(400, ['ok' => false]);
if (!in_array($d['action'], ['analytics', 'necessary', 'withdrawn'], true)
    || !is_string($d['consentVersion']) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $d['consentVersion'])
    || !is_string($d['textHash']) || !preg_match('/^[0-9a-f]{64}$/', $d['textHash'])) out(400, ['ok' => false]);

$dir = getenv('RR_PRIVACY_LOG_DIR') ?: dirname(__DIR__, 3) . '/privacy-log';
if (!is_dir($dir) && !@mkdir($dir, 0700, true)) out(500, ['ok' => false]);
$file = $dir . '/' . gmdate('Y-m') . '.jsonl';
// ponytail: global cap of 20 MB per month instead of per-client rate limiting (no IP is kept); add a limiter if the cap is ever hit
if (is_file($file) && filesize($file) > 20 * 1024 * 1024) out(507, ['ok' => false]);

$id = bin2hex(random_bytes(16));
$line = json_encode([
    'receiptId' => $id,
    'action' => $d['action'],
    'consentVersion' => $d['consentVersion'],
    'textHash' => $d['textHash'],
    'time' => gmdate('Y-m-d\TH:i:s\Z'),
], JSON_UNESCAPED_SLASHES) . "\n";
if (file_put_contents($file, $line, FILE_APPEND | LOCK_EX) === false) out(500, ['ok' => false]);
out(200, ['ok' => true, 'receiptId' => $id]);

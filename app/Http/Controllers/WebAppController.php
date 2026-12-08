<?php

namespace App\Http\Controllers;

use App\Models\FsNode;
use App\Support\WebApps;
use App\Support\WebPackage;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Файли встановленої веб-програми для пісочниці (iframe sandbox без allow-same-origin).
 *
 * Маршрут працює без cookie й сеансу: доступ дає лише дескриптор у адресі. Заголовок CSP sandbox
 * ізолює сторінку й тоді, коли її відкрито напряму, — програма отримує непрозорий origin і не бачить
 * сеансу, CSRF-токена чи вікон Vikno OS. У кожну HTML-сторінку на початок <head> вбудовується
 * Vikno SDK: localStorage, sessionStorage і document.cookie, яких пісочниця не має, працюють через
 * систему (дані зберігаються у ~\Дані програм), а Диспетчер завдань отримує навантаження й сигнали.
 */
class WebAppController extends Controller
{
    private const SANDBOX = 'sandbox allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads allow-pointer-lock';

    private static ?string $sdk = null;

    public function show(Request $request, string $ticket, string $path = ''): Response
    {
        if ($request->isMethod('OPTIONS')) {
            return response('', 204, $this->headers('text/plain') + [
                'Access-Control-Allow-Methods' => 'GET, HEAD, OPTIONS',
                'Access-Control-Allow-Headers' => '*',
                'Access-Control-Max-Age' => '600',
            ]);
        }

        $folder = WebApps::folderFromTicket($ticket);
        if ($folder === null) {
            return $this->error(410, 'Дескриптор програми недійсний або застарів. Закрийте програму й запустіть її знову з меню «Пуск».');
        }
        $node = WebApps::resolve($folder, $path);
        if ($node === null && $path === '') {
            return $this->error(404, 'Програму видалено.');
        }
        if ($node?->isDir()) {
            if ($path !== '' && ! str_ends_with($path, '/')) {
                return redirect('/vapp/'.$ticket.'/'.implode('/', array_map('rawurlencode', explode('/', $path))).'/', 301);
            }
            $node = WebApps::resolve($node->id, 'index.html') ?? WebApps::resolve($node->id, 'index.htm');
        }
        // Віддаються лише типи файлів веб-програми: маніфест <id>.app та інші службові файли — ні
        $mime = $node && ! $node->isDir() ? WebPackage::mime($node->name) : null;
        if ($mime === null) {
            return $this->error(404, 'Файл «'.$path.'» не знайдено в папці програми.');
        }

        $name = $node->name;
        $content = (string) FsNode::whereKey($node->id)->value('content');
        if (WebPackage::isBinary($name) && str_starts_with($content, 'data:')) {
            $content = (string) base64_decode(substr($content, strpos($content, ',') + 1));
        } elseif (WebPackage::isHtml($name)) {
            $content = $this->injectSdk($this->rebase($content, $ticket, false));
        } elseif (WebPackage::extension($name) === 'css') {
            $content = $this->rebase($content, $ticket, true);
        }
        if (str_starts_with($mime, 'text/') || in_array($mime, ['application/json', 'application/xml', 'image/svg+xml', 'application/manifest+json'], true)) {
            $mime .= '; charset=utf-8';
        }

        return response($request->isMethod('HEAD') ? '' : $content, 200, $this->headers($mime) + [
            'Content-Length' => (string) strlen($content),
        ]);
    }

    /**
     * Шляхи від кореня сайту (/assets/app.js — так збирають Vite, Create React App тощо) у програмі означають
     * корінь її власної папки, а не сайту Vikno: у HTML-атрибутах і CSS url() вони переводяться на /vapp/{дескриптор}/.
     * Адреси з протоколом і //cdn… не змінюються.
     */
    private function rebase(string $content, string $ticket, bool $css): string
    {
        $root = '/vapp/'.$ticket.'/';
        $pattern = $css
            ? '#(url\(\s*["\']?)/(?!/)#i'
            : '#(\b(?:src|href|action|poster|data)\s*=\s*["\']?)/(?!/)#i';

        return (string) preg_replace($pattern, '$1'.$root, $content);
    }

    /** Vikno SDK — першим скриптом сторінки, щоб підміна localStorage спрацювала до коду програми. */
    private function injectSdk(string $html): string
    {
        self::$sdk ??= (string) file_get_contents(resource_path('js/os/sdk/vikno-sdk.js'));
        $tag = "<script data-vikno-sdk>\n".str_ireplace('</script', '<\/script', self::$sdk)."\n</script>";

        foreach (['/<head\b[^>]*>/i', '/<html\b[^>]*>/i', '/<!doctype\b[^>]*>/i'] as $pattern) {
            if (preg_match($pattern, $html, $m, PREG_OFFSET_CAPTURE)) {
                $at = $m[0][1] + strlen($m[0][0]);

                return substr($html, 0, $at).$tag.substr($html, $at);
            }
        }

        return $tag.$html;
    }

    private function error(int $status, string $message): Response
    {
        $html = '<!doctype html><meta charset="utf-8"><title>Vikno OS</title>'
            .'<body style="font:14px system-ui,sans-serif;margin:2em;color:#222"><h1 style="font-size:18px">Vikno OS</h1><p>'
            .e($message).'</p></body>';

        return response($html, $status, $this->headers('text/html; charset=utf-8'));
    }

    /** @return array<string, string> */
    private function headers(string $type): array
    {
        return [
            'Content-Type' => $type,
            'Content-Security-Policy' => self::SANDBOX,
            // Сторінка з непрозорим origin вантажить модулі, шрифти й fetch('data.json') як «чужі» — потрібен CORS
            'Access-Control-Allow-Origin' => '*',
            'X-Content-Type-Options' => 'nosniff',
            // Дескриптор у адресі не має потрапити до сторонніх сайтів (CDN) через заголовок Referer
            'Referrer-Policy' => 'no-referrer',
            'Cache-Control' => 'no-cache, private',
            'X-Robots-Tag' => 'noindex',
        ];
    }
}

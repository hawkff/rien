import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { test, expect, _electron as electron } from '@playwright/test';

const appPath = path.resolve(import.meta.dirname, '..');
const site = 'https://music.\u0079\u006f\u0075\u0074\u0075\u0062\u0065.com';

test('Subscriptions fetches on demand, merges pages by date and plays the selected upload', async () => {
  const profile = test.info().outputPath('profile');
  mkdirSync(profile, { recursive: true });
  writeFileSync(
    path.join(profile, 'config.json'),
    JSON.stringify({
      url: 'about:blank',
      options: { language: 'en' },
      plugins: {
        'subscriptions-feed': { enabled: true },
        'view-count': { enabled: true, date: 'exact' },
      },
    }),
  );
  const app = await electron.launch({
    cwd: appPath,
    args: [
      appPath,
      `--user-data-dir=${profile}`,
      '--no-sandbox',
      '--disable-gpu',
    ],
  });
  try {
    const page = await app.firstWindow();
    const requests = [];
    await page.route('https://i.ytimg.com/**', (route) => route.abort());
    await page.route('**/feeds/videos.xml?*', (route) => {
      const id = new URL(route.request().url()).searchParams.get('channel_id');
      requests.push(id);
      const n = id.endsWith('1') ? 1 : 2;
      if (id.endsWith('3')) return route.fulfill({ status: 503, body: '' });
      return route.fulfill({
        headers: { 'Access-Control-Allow-Origin': '*' },
        contentType: 'application/atom+xml',
        body: `<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="urn:yt">
        <entry><yt:videoId>sample0000${n}</yt:videoId><title>Track &amp; ${n}</title><published>2025-03-0${n}T00:00:00Z</published></entry>
        <entry><yt:videoId>shared00000</yt:videoId><title>Shared</title><published>2025-02-01T00:00:00Z</published></entry>
        <entry><yt:videoId>bogus</yt:videoId><title>Broken</title></entry>
      </feed>`,
      });
    });
    await page.route(`${site}/**`, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><html lang="en-US"><body>
      <ytmusic-app><ytmusic-nav-bar><div class="right-content" id="right-content"></div></ytmusic-nav-bar>
      <div id="movie_player"><video></video></div>
      <ytmusic-player-bar><div id="like-button-renderer"></div></ytmusic-player-bar></ytmusic-app>
      <script>
        const app = document.querySelector('ytmusic-app');
        app.addEventListener('yt-navigate', e=>document.body.dataset.play=e.detail.endpoint.watchEndpoint.videoId);
        const artist = n => ({musicTwoRowItemRenderer:{title:{runs:[{text:'Artist '+n}]},navigationEndpoint:{browseEndpoint:{
          browseId:'UC'+String(n).padStart(22,'0'),
          browseEndpointContextSupportedConfigs:{browseEndpointContextMusicConfig:{pageType:'MUSIC_PAGE_TYPE_ARTIST'}}
        }}}});
        app.networkManager={fetch:async (_,body) => body.continuation==='next'
          ? {continuationContents:{gridContinuation:{items:[artist(2),artist(3)]}}}
          : {sectionListRenderer:{contents:[{gridRenderer:{items:[artist(1)],continuations:[{nextContinuationData:{continuation:'next'}}]}}]}}
        };
        Object.assign(document.querySelector('#movie_player'),{
          getVideoData:()=>({video_id:'one'}), getCurrentTime:()=>0, getPlayerState:()=>2,
          getPlayerResponse:()=>({videoDetails:{viewCount:'100'},microformat:{microformatDataRenderer:{uploadDate:'2025-03-01'}}}),
        });
      </script></body></html>`,
      }),
    );
    await page.goto(`${site}/`);
    await expect(page.locator('.rien-views')).toHaveText(
      '100 views · Mar 1, 2025',
    );
    const button = page.getByRole('button', { name: 'Subscriptions feed' });
    await expect(button).toBeVisible();
    expect(requests).toHaveLength(0);
    await button.click();
    const rows = page.locator('.rien-feed .release');
    await expect(rows.locator('b')).toHaveText([
      'Track & 2',
      'Track & 1',
      'Shared',
    ]);
    await expect(page.locator('.rien-feed [role=status]')).toContainText(
      'Could not load',
    );
    expect(requests).toHaveLength(3);
    await rows.first().click();
    await expect(page.locator('body')).toHaveAttribute(
      'data-play',
      'sample00002',
    );
    await expect(rows).toHaveCount(0);
    await button.click();
    await expect(rows).toHaveCount(3);
    expect(requests).toHaveLength(4);
    await page.keyboard.press('Escape');
    await expect(rows).toHaveCount(0);
    await page.evaluate(() =>
      window.ipcRenderer.invoke('peard:set-config', 'subscriptions-feed', {
        enabled: false,
      }),
    );
    await expect(button).toHaveCount(0);
  } finally {
    await app.close();
  }
});

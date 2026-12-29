import { jaroWinkler } from '@skyra/jaro-winkler';

import { lrcLines } from '../parsers/timed';
import { config } from '../renderer/signals';

import type { LyricProvider, LyricResult, SearchSongInfo } from '../types';

export class RateLimitError extends Error {
  readonly retryAt: number;

  constructor(retryAt: number) {
    super('HTTP 429');
    this.retryAt = retryAt;
  }
}

const retryTime = (header: string | null) => {
  const now = Date.now();
  const value = header?.trim() ?? '';
  if (/^\d+$/.test(value)) {
    const time = now + Number(value) * 1000;
    if (Number.isFinite(new Date(time).getTime())) return time;
  }
  // Date.parse also accepts numbers like "-1" as dates.
  const date = value.includes(':') ? Date.parse(value) : NaN;
  return Number.isFinite(date) ? date : now + 60_000;
};

export class LRCLib implements LyricProvider {
  name = 'LRCLib';
  baseUrl = 'https://lrclib.net';
  private retryAt = 0;

  private async request(query: URLSearchParams) {
    if (Date.now() < this.retryAt) throw new RateLimitError(this.retryAt);
    const url = `${this.baseUrl}/api/search?${query.toString()}`;
    const response = await fetch(url);
    if (response.status === 429) {
      this.retryAt = Math.max(
        this.retryAt,
        retryTime(response.headers.get('Retry-After')),
      );
      throw new RateLimitError(this.retryAt);
    }
    if (!response.ok) {
      throw new Error(`bad HTTPStatus(${response.statusText})`);
    }
    const data = (await response.json()) as LRCLIBSearchResponse;
    if (!Array.isArray(data)) {
      throw new Error(`Expected an array, instead got ${typeof data}`);
    }
    return data;
  }

  async search({
    title,
    alternativeTitle,
    artist,
    album,
    songDuration,
    tags,
  }: SearchSongInfo): Promise<LyricResult | null> {
    const query = new URLSearchParams({
      artist_name: artist,
      track_name: title,
    });
    if (album) query.set('album_name', album);

    let data = await this.request(query);
    if (!data.length && config()?.showLyricsEvenIfInexact) {
      for (const q of new Set([alternativeTitle || title, title])) {
        data = await this.request(new URLSearchParams({ q }));
        if (data.length) break;
      }
    }

    const filteredResults = [];
    for (const item of data) {
      const { artistName } = item;

      const artists = artist.split(/[&,]/g).map((i) => i.trim());
      const itemArtists = artistName.split(/[&,]/g).map((i) => i.trim());

      // Try to match using artist name first
      const permutations = [];
      for (const artistA of artists) {
        for (const artistB of itemArtists) {
          permutations.push([artistA.toLowerCase(), artistB.toLowerCase()]);
        }
      }

      for (const artistA of itemArtists) {
        for (const artistB of artists) {
          permutations.push([artistA.toLowerCase(), artistB.toLowerCase()]);
        }
      }

      let ratio = Math.max(...permutations.map(([x, y]) => jaroWinkler(x, y)));

      // If direct artist match is below threshold and we have tags, try matching with tags
      if (ratio <= 0.9 && tags && tags.length > 0) {
        // Filter out the artist from tags to avoid duplicate comparisons
        const filteredTags = tags.filter(
          (tag) => tag.toLowerCase() !== artist.toLowerCase(),
        );

        const tagPermutations = [];
        // Compare each tag with each item artist
        for (const tag of filteredTags) {
          for (const itemArtist of itemArtists) {
            tagPermutations.push([tag.toLowerCase(), itemArtist.toLowerCase()]);
          }
        }

        // Compare each item artist with each tag
        for (const itemArtist of itemArtists) {
          for (const tag of filteredTags) {
            tagPermutations.push([itemArtist.toLowerCase(), tag.toLowerCase()]);
          }
        }

        if (tagPermutations.length > 0) {
          const tagRatio = Math.max(
            ...tagPermutations.map(([x, y]) => jaroWinkler(x, y)),
          );

          // Use the best match ratio between direct artist match and tag match
          ratio = Math.max(ratio, tagRatio);
        }
      }

      if (ratio <= 0.9) continue;
      filteredResults.push(item);
    }

    filteredResults.sort(({ duration: durationA }, { duration: durationB }) => {
      const left = Math.abs(durationA - songDuration);
      const right = Math.abs(durationB - songDuration);

      return left - right;
    });

    const closestResult = filteredResults[0];
    if (!closestResult) {
      return null;
    }

    if (Math.abs(closestResult.duration - songDuration) > 15) {
      return null;
    }

    if (closestResult.instrumental) {
      return null;
    }

    const raw = closestResult.syncedLyrics;
    const plain = closestResult.plainLyrics;
    if (!raw && !plain) {
      return null;
    }

    return {
      title: closestResult.trackName,
      artists: closestResult.artistName.split(/[&,]/g),
      lines: raw ? lrcLines(raw) : undefined,
      lyrics: plain,
    };
  }
}

type LRCLIBSearchResponse = {
  id: number;
  name: string;
  trackName: string;
  artistName: string;
  albumName: string;
  duration: number;
  instrumental: boolean;
  plainLyrics: string;
  syncedLyrics: string;
}[];

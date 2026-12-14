import { parsePlaylist, VideoUnavailableError } from './playlist';

const PLAYLIST_URL = 'https://videonme-basket-10.wbbasket.ru/vol114/part60417/604174866/hls/1440p/index.m3u8';
const SEGMENT_BASE = 'https://videonme-basket-10.wbbasket.ru/vol114/part60417/604174866/hls/1440p';

// The recorded playlist of 604174866 (docs/research/wb-media-download.md, Q3).
const recordedPlaylist = `#EXTM3U
#EXT-X-PLAYLIST-TYPE:VOD
#EXT-X-TARGETDURATION:5
#EXT-X-VERSION:3
#EXT-X-MEDIA-SEQUENCE:0
#EXTINF:4.433
1.ts
#EXTINF:2.6
2.ts
#EXTINF:2.866
3.ts
#EXTINF:1.533
4.ts
#EXT-X-ENDLIST
`;

describe('parsePlaylist', () => {
  it('lists the segments of the recorded playlist in order, resolved against the playlist URL', () => {
    expect(parsePlaylist(recordedPlaylist, PLAYLIST_URL).segments).toEqual([
      { url: `${SEGMENT_BASE}/1.ts`, duration: 4.433 },
      { url: `${SEGMENT_BASE}/2.ts`, duration: 2.6 },
      { url: `${SEGMENT_BASE}/3.ts`, duration: 2.866 },
      { url: `${SEGMENT_BASE}/4.ts`, duration: 1.533 },
    ]);
  });

  it('accepts CRLF line endings and #EXTINF titles', () => {
    const playlist = '#EXTM3U\r\n#EXTINF:5.2,Видео\r\n1.ts\r\n#EXT-X-ENDLIST\r\n';

    expect(parsePlaylist(playlist, PLAYLIST_URL).segments).toEqual([{ url: `${SEGMENT_BASE}/1.ts`, duration: 5.2 }]);
  });

  it('accepts #EXT-X-DISCONTINUITY-SEQUENCE without a discontinuity', () => {
    const playlist = recordedPlaylist.replace('#EXT-X-MEDIA-SEQUENCE:0', '#EXT-X-MEDIA-SEQUENCE:0\n#EXT-X-DISCONTINUITY-SEQUENCE:0');

    expect(parsePlaylist(playlist, PLAYLIST_URL).segments).toHaveLength(4);
  });

  it.each([
    ['is encrypted (#EXT-X-KEY)', recordedPlaylist.replace('#EXTINF:4.433', '#EXT-X-KEY:METHOD=AES-128,URI="k"\n#EXTINF:4.433')],
    ['has fMP4 segments (#EXT-X-MAP)', recordedPlaylist.replace('#EXTINF:4.433', '#EXT-X-MAP:URI="init.mp4"\n#EXTINF:4.433')],
    ['has byte-range segments (#EXT-X-BYTERANGE)', recordedPlaylist.replace('1.ts', '#EXT-X-BYTERANGE:1000@0\n1.ts')],
    ['has a discontinuity (#EXT-X-DISCONTINUITY)', recordedPlaylist.replace('#EXTINF:2.6', '#EXT-X-DISCONTINUITY\n#EXTINF:2.6')],
    ['is not an HLS playlist', '<html>Not found</html>'],
    ['has no segments', '#EXTM3U\n#EXT-X-ENDLIST\n'],
  ])('rejects a playlist that %s', (_label, playlist) => {
    expect(() => parsePlaylist(playlist, PLAYLIST_URL)).toThrow(VideoUnavailableError);
  });
});

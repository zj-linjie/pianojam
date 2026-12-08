export const SONGS = [
  { id: 'voxel-revolution', title: 'Voxel Revolution', artist: 'Kevin MacLeod', tag: '像素电子', bpm: 122, duration: 130, color: 'cyan', isrc: 'USUAN2000025' },
  { id: 'local-forecast', title: 'Local Forecast', artist: 'Kevin MacLeod', tag: '轻快爵士', bpm: 93, duration: 165, color: 'peach', isrc: 'USUAN1300010' },
  { id: 'cipher', title: 'Cipher', artist: 'Kevin MacLeod', tag: '电子律动', bpm: 150, duration: 231, color: 'violet', isrc: 'USUAN1100844' },
].map(song => ({ ...song, source: '内置曲目', url: `/music/${song.id}.mp3`, chartUrl: `/charts/${song.id}.json` }));
export const formatTime = seconds => `${Math.floor(Math.max(0, seconds) / 60)}:${String(Math.floor(Math.max(0, seconds) % 60)).padStart(2, '0')}`;

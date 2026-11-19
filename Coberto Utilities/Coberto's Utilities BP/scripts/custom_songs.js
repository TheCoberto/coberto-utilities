// Custom songs for the Music Selector. They show up in its menu, in the
// "Songs players can queue" settings and in the autoplay loop, next to the
// music discs.
//
// To add a song:
// 1. Save it as .ogg (mono, about 96 kbps keeps the pack small) in the
//    resource pack's sounds/custom folder, like sounds/custom/my_song.ogg.
// 2. Add it to the resource pack's sounds/sound_definitions.json:
//      "coberto.song.my_song": {
//        "category": "record",
//        "max_distance": 64,
//        "sounds": [ { "name": "sounds/custom/my_song", "stream": true } ]
//      }
// 3. Add a line below. id matches the part after "coberto.song.", name is
//    what players see and length is how long the song is in seconds, so the
//    next song starts on time.
//      { id: "my_song", name: "My Song", length: 183 },
//
// Only include songs you're allowed to share: this repo and its releases are public.

export const CUSTOM_SONGS = [];

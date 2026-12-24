# Garden photo ratios

How the Swan Boats and the footbridge were proportioned (issue #15). No engineering
drawing of either was found, so everything here is a **ratio read off photographs**.
The game's versions remain **artistically stylized**, not a survey or a reconstruction.
The photographs are references only: none is copied into the repository.

## Photographs

| | View | Source |
| --- | --- | --- |
| A | Side on, boat passing under the bridge | [pbase, 101285016](https://a4.pbase.com/o6/93/329493/1/101285016.lMpEY93a.MASep05174.jpg) |
| B | Side on, long lens, boat and two piers | [JewishBoston, credited to Kenneth Wiedemann](https://cdn.jewishboston.com/uploads/2018/06/swan-boat-1.jpg) |
| C | Three-quarter from the stern | [WorldAtlas / Shutterstock](https://www.worldatlas.com/upload/5f/e9/cf/boston-gardens-swan-boats-shutterstock-2660885143-s3cdn.jpg) |
| D | Low, from the bank, looking up at a pier | [The Odyssey](https://www.theodysseyonline.com/media-library/image.jpg?id=11020059&quality=80&width=800) |

## Measured by eye, in pixels

Heights are above the boat deck or the bridge deck at that object, so both ends of a
ratio sit at about the same distance from the camera. Expect 5 to 10% error; D looks
up at its pier, which shortens the lamp.

| Ratio | A | B | C | D | v1.0.1 | Now |
| --- | --- | --- | --- | --- | --- | --- |
| Swan crown : seated heads | 1.32 | 1.19 | 1.35 | 1.31 | 1.24 | 1.29 |
| Operator's cap : swan crown | 1.00 | 0.98 | 0.89 | 0.94 | n/a, sat in front of the swan | 0.91 |
| Globe top : pier top | 1.80 | 1.85 and 1.91 | - | 1.67 | 1.42 | 1.81 |
| Pier top : standing adult | 1.62 | 1.57 | - | - | 1.54 | 1.54 |
| Chain springing : pier top | - | 0.71 | - | - | above the pier | 0.71 |

Also corrected because all four photographs agree: the operator sits behind the swan's
neck; the deck rides low on two pontoons with upswept ends; benches are red frames with
wooden slats; the chains brush the deck at midspan; rails, chains and lamp posts are one
pale blue.

## Left alone on purpose

- **Bridge length and arch.** The game's deck is 48 m; [HistoricBridges.org](https://historicbridges.org/bridges/browser/?bridgebrowser=massachusetts%2Fbostonpublicgardenbridge%2F)
  lists 100 ft (30.5 m), with an estimated 50 ft main span. The real walkway is also much
  flatter. Changing either moves the lagoon, island, paths, geese and boat route together.
- **Five benches.** The [operator's history](https://swanboats.com/history/) says five; A, B, C
  and D each seem to show six. The published figure wins until someone counts at the dock.
- The [HAER record MA-76](https://www.loc.gov/pictures/item/ma1342/) may hold real
  measurements. It refused automated access and was not read.

`harness/browser-smoke.mjs` measures these ratios on the rendered meshes, and repeats the
triangle-level underpass check for the full ride.

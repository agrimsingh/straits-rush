# Seated diners

Closed 3D bodies of invented adults, each assembled from separately modelled parts and posed at a table, with meals in front of them. Drawn by `src/characters/it/dinefit/`.

**Textures are AI-generated.** Every sheet of people, cloth and food was made with the GenerateImage tool. Head, cloth and food sheets came from text-only prompts. Each full-body sheet took the generated head sheet of the same invented person as its only input image. The sheets and their verbatim prompts are kept outside git in `internal/characters/sources/it-dinefit3/` and, for the food, `internal/characters/sources/it-dinefit2/` of the project store.

- `marks.swift` and `prep.py` key the backdrop out of each sheet, split its views and find face landmarks and body joints.
- `head.py` sculpts a head to the close-up front, profile and back views and adds a shell for hair that frames the face.
- `tailor.py` measures garments, limbs and shoes on the standing A-pose sheet, builds each part with one continuous unwrap, adds cloth folds and bends the body into a seated pose. It also builds the arms, hands and utensils that the shader moves between dish and mouth.
- `loft.py` holds the helpers for lofted surfaces and texture baking.
- `cast.json` lists the people, their acts, hair and clothing.
- `food.py` and `mesh.py` model plates, bowls, drinks and trays.
- `bake.py` packs the bodies and meals into one set.
- `harvest.ts`, `seats.py` and `terraces.py` find empty dining chairs in terrace geometry.
- `halls.ts` records where each diner's meal goes in the hawker halls. Builders elsewhere offer their tables at run time through `served.table` in `src/world/crowds/shared/served.ts`.
- `build.sh SHEETS WORK` runs the whole chain over one folder holding the sheets.
- `capture.ts` renders before and after views.

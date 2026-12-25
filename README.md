# 一笔一画 · Five strokes

A practice site for HSK 6 and HSK 7–9 words and phrases, plus idioms and slang from the YouTube channel 周扒片.
Each phrase earns the five strokes of 正, one for each kind of question you get right:
recognize it, fill the gap, judge the usage, type it, use it.
The interface is in Chinese. Definitions, usage notes and translations are in English.

## Run it

    cd site && python3 -m http.server 8000     # then open http://localhost:8000

To put it online, open the repo's **Settings → Pages** and set **Source** to **GitHub Actions**. Every push to `main` then publishes the `site` folder. No build step or server.

## What's in it

| Set | Size | Has |
| --- | --- | --- |
| Study deck | 120 words and phrases (60 from 周扒片, 60 HSK and everyday) | meaning, usage note, sentence, paragraph, lookalikes, common mistake, translation, plus 3 new sentences and 3 misuses used only in practice |
| Word bank | 5,814 words, HSK 6 and 7–9 (2025 revision) | pinyin and dictionary definition |

- Notes, sentences and paragraphs in the study deck were written for this project by Claude, not taken from the videos. If one sounds off to you, fix it in `content/`.
- The 周扒片 phrases come from the channel's video titles and descriptions. A few are the plain form of a pun in the title (资手遮天 → 一手遮天). The videos checked had no captions, so there are no transcripts here.
- To mine a real transcript, paste it or open an .srt/.vtt/.txt file on the site's **字幕** page.

## Add or edit phrases

Edit `content/deck-channel.txt`, `content/deck-hsk.txt` or `content/deck-two.txt` (two-character words). One block per phrase:

    # 猝不及防 | lonely          phrase | key in sources.tsv (channel phrases only)
    d: meaning
    n: usage note
    s: sentence || translation
    p: paragraph
    t: English to translate || model answer
    x: lookalike=meaning; lookalike=meaning; lookalike=meaning
    b: sentence that misuses it || why it's wrong

Then rebuild. The script stops and names the phrase if a field is missing.

    pip install jieba pypinyin
    tools/fetch_vendor.sh          # first time only
    python tools/build_data.py

New characters show in your system font until you also run `tools/build_fonts.py`.

Practice questions never reuse the study page. Their sentences live in `content/practice-*.txt`, and every study phrase needs three of each:

    # 猝不及防
    + new sentence that uses it correctly, once || translation
    - sentence that misuses it || short reason, with the right word

Phrases that could both fit the same gap are listed in `NEAR` in `site/app.js`, so they are never offered against each other.
New phrases come up in a different random order each time the site is opened.

### Fixing a pinyin or a definition

| What's wrong | Edit |
| --- | --- |
| A word you tap in an example | `content/glosses.txt`. `下[过]来` style entries apply only in that spot. |
| An example split into the wrong words | `content/cuts.txt` |
| A word-bank entry | `content/bank.txt` |
| A study-deck phrase | its block in `content/deck-*.txt`; pinyin in `OVERRIDE` in `tools/build_data.py` |

The build lists any word in the examples that has more than one reading and no entry in `glosses.txt`, so a wrong 了 or 得 can't slip in unnoticed.
A dot before a syllable (zǎo ·shang) marks a light tone. 一 and 不 keep their dictionary tones, as in most dictionaries.

## How reviews are spaced

Strokes 1–3 come in the first sitting. Stroke 4 comes the next day and stroke 5 three days later. After that the gap is 7 days, then roughly doubles (up to 240 days). Missing a five-stroke phrase takes it back to three.

## Where progress lives

In your browser's storage. **练习 → 设置与备份** copies it to another device. The version hosted on claude.ai syncs by itself, has Claude check your sentences, and can write examples for word-bank entries. On GitHub Pages you compare against a model answer and grade yourself.

## Credits

- Definitions: [CC-CEDICT](https://www.mdbg.net/chinese/dictionary?page=cc-cedict), CC BY-SA 4.0, via `cedict-json`. The files in `site/data` that contain them are under the same licence.
- HSK lists: [complete-hsk-vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary), MIT.
- Fonts: LXGW WenKai and Onest, SIL Open Font License (texts in `site/fonts`). WenKai is cut down to the characters used.
- Video titles belong to 周扒片 and link to the originals.

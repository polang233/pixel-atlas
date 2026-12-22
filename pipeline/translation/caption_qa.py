"""Offline review signals for English-to-Chinese sprite captions."""

import re
from unicodedata import normalize


def _rules(entries):
    source = re.compile(
        r"\b(?:" + "|".join(
            f"(?P<{name}>{english})" for name, english, _ in entries
        ) + r")\b"
    )
    return source, {name: re.compile(chinese) for name, _, chinese in entries}


_COLORS = _rules((
    ("red", r"red|scarlet|crimson|vermilion|burgundy|maroon", r"红|赤|朱色|绛|胭脂|紅"),
    ("orange", r"orange", r"橙|橘|桔|柑橘色"),
    ("yellow", r"yellow|ochre|mustard[- ]yellow", r"黄|黃|赭"),
    ("green", r"green|chartreuse|olive[- ]green", r"绿|緑|綠|翠|碧|青葱|青翠|青色"),
    ("blue", r"blue|azure|indigo|navy[- ]blue", r"蓝|藍|靛|蔚|青色|藏青|天青"),
    ("teal", r"teal|turquoise|cyan|aquamarine", r"青|碧|湖蓝|湖藍|松石|蓝绿|绿蓝|藍綠|綠藍"),
    ("purple", r"purple|violet|lavender", r"紫|薰衣草色|薰衣草紫|丁香色"),
    ("pink", r"pink|magenta|fuchsia", r"粉|桃红|桃紅|品红|品紅|玫红|玫紅|洋红|洋紅|玫瑰色"),
    ("black", r"black", r"黑|漆墨|墨色|炭色|乌|烏|玄色|墨[底纹紋]"),
    ("white", r"white", r"白|雪色|象牙色"),
    ("gray", r"gr[ae]y", r"灰|铅色|鉛色"),
    ("brown", r"brown|umber", r"棕|褐|咖啡色|茶色|栗色"),
    ("beige", r"beige|cream(?:y)?[- ]colou?red|cream|tan", r"米[色白黄黃棕褐]?|奶[油白黄黃]|乳白|杏色|卡其|浅[棕褐黄]|淺[棕褐黃]|暖白|淡[黄黃白棕褐]"),
    ("gold", r"rose[- ]gold|gold(?:en)?", r"金|鎏金"),
    ("silver", r"silvery?", r"银|銀"),
))
# These names and material phrases do not independently specify a hue.
_COLOR_NAMES = re.compile(
    r"\b(?:black[- ](?:widow|smith|board|bird|berry|thorn|pepper|hole|forest|tea)"
    r"|blue[- ](?:bell|berry|jay|cheese|whale)|red[- ](?:panda|deer|onion)"
    r"|white[- ](?:board|oak)|brown[- ](?:bear|sugar)|green[- ](?:tea|bean)"
    r"|orange[- ](?:juice|peel|slice|zest|blossom|tree|soda)"
    r"|lavender[- ](?:sprig|plant|flower|oil|bundle)|cream[- ](?:cheese|jug|soda)"
    r"|whipped cream|violet[- ](?:flower|plant))\b"
)
_AMBIGUOUS_COLOR_HEADS = frozenset(("orange", "violet", "lavender", "cream", "tan"))
_PALETTES = _rules((
    ("black_white", r"black[- ]and[- ]white|white[- ]and[- ]black|black[- ]white|b&w",
     r"黑[^,.;!?。]{0,8}白|白[^,.;!?。]{0,8}黑"),
    ("monochrome", r"monochrom(?:e|atic)|single[- ]colou?r(?:ed)?",
     r"[单單]一?色|同色系|一色|纯色|純色|黑白|灰[阶階度]|通体[红黄蓝绿黑白灰紫]|通體[紅黃藍綠黑白灰紫]"),
    ("grayscale", r"gr[ae]y[- ]?scale", r"灰[阶階度]|黑白|灰色调|灰色調"),
    ("two_tone", r"(?:two|dual)[- ]tone[ds]?|two[- ]colou?r(?:ed|s)?|duotone",
     r"[双雙两兩二]色|[两兩二][种種](?:配色|颜色|顏色|色)|撞色|拼色|双拼|雙拼"),
    ("multicolor", r"multi[- ]colou?r(?:ed)?|many[- ]colou?red|colou?rful",
     r"多色|多[彩颜色顏]|彩色|彩绘|彩繪|缤纷|繽紛|斑斓|斑斕|五[彩颜顏]|七彩|彩虹|各[色種种]"),
    ("rainbow", r"rainbow(?:[- ]colou?red)?", r"彩虹|虹彩|七彩|七[色种種]|五[彩色]|缤纷|繽紛"),
    ("pastel", r"pastels?|soft[- ](?:colou?rs?|palette)",
     r"粉彩|粉[嫩柔]|淡|浅|淺|柔[和软軟]|低饱和|低飽和|马卡龙|馬卡龍|糖果色"),
    ("neon", r"neon|fluorescent", r"霓虹|荧[光色]|螢[光色]|萤光|電光|电光|炫光"),
    ("gradient", r"gradient|ombr[eé]", r"渐[变层]|漸[變層]|过渡|過渡|晕染|暈染|由.+(?:到|转|轉)"),
    ("colorless", r"colou?rless", r"无色|無色|透明"),
    ("sepia", r"sepia", r"棕|褐|怀旧[色调調]|懷舊[色调調]|泛黄|泛黃"),
    ("warm", r"warm[- ](?:tones?|toned|colou?rs?|palette)", r"暖|温色|溫色"),
    ("cool", r"cool[- ](?:tones?|toned|colou?rs?|palette)", r"冷|寒色"),
    ("muted", r"muted[- ](?:tones?|colou?rs?|palette)|desaturated", r"低[饱飽]和|柔和|灰[调調]|淡雅|暗淡|黯淡"),
    ("vivid", r"vivid[- ](?:tones?|colou?rs?|palette)|high[- ]saturation", r"[鲜鮮]艳|鮮豔|亮丽|亮麗|高[饱飽]和|浓艳|濃豔"),
))
_VIEWS = _rules((
    ("three_quarter",
     r"(?:(?:three|3)[- ]quarters?|3\s*/\s*4)(?:[- ](?:front|rear|back))?[- ](?:view|angle|perspective)"
     r"|(?:viewed|seen) (?:from|at) (?:a )?(?:three[- ]quarters?|3/4)",
     r"[四4]分之[三3]|3\s*/\s*4|四三|[三3]分位|斜[视視]角"
     r"|[侧側]前|[侧側]後|[侧側]后|[前后後]侧|[前后後]側|斜[前后後侧側面视視]|45\s*(?:度|°)"),
    ("top", r"(?:top|overhead|bird'?s[- ]eye)[- ](?:view|angle)|top[- ]down"
     r"|from (?:directly )?above", r"俯[视視瞰拍]|从上|從上|上方|自上而下|鸟瞰|鳥瞰|顶视|頂視"),
    ("bottom", r"(?:bottom|underside)[- ]view|from (?:directly )?below|worm'?s[- ]eye[- ]view",
     r"仰[视視拍]|从下|從下|自下而上|底[部面视視]|下方"),
    ("front", r"(?:front|frontal)[- ](?:view|angle)|front[- ]facing|from the front|head[- ]on",
     r"正[面向视視]|前[面方视視]|迎面|朝前|面向前"),
    ("back", r"(?:back|rear)[- ](?:view|angle)|rear[- ]facing|from the back|(?:seen|viewed) from behind",
     r"背[面影视視]|[后後][面方视視]|背对|背對|朝[后後]"),
    ("side", r"(?:side|profile|lateral)[- ](?:view|angle)|side[- ]on|in profile|from the side",
     r"[侧側]|横向|橫向"),
    ("isometric", r"isometric", r"等[距角轴軸]|轴测|軸測|斜[俯视視]|立体|立體"),
    ("close", r"close[- ]?up", r"特写|特寫|近[景距拍]"),
))
_DIRECTIONS = _rules((
    ("left", r"left(?:ward[s]?)?", r"左"),
    ("right", r"right(?:ward[s]?)?(?![- ](?:angle|angled|triangle|correct|way)\b)", r"右"),
    ("above", r"on top(?: of)?|at the top|atop|above", r"顶|頂|上"),
    ("below", r"at the bottom|underneath|beneath|below|under", r"下|底"),
    ("front", r"in front of|on the front|front[- ](?:pocket|panel|edge)|facing forward",
     r"前|正面|迎面"),
    ("back", r"behind|at the (?:back|rear)|on the (?:back|rear)|facing away|backward[s]?",
     r"背|后|後"),
    ("inside", r"inside(?: of)?|on the inside", r"内|內|里|裡|中"),
    ("outside", r"outside(?: of)?|on the outside", r"外"),
    ("side", r"on (?:one|the) side|side[- ](?:pocket|stripe[s]?|panel|edge)", r"[侧側旁边邊]"),
))
_NEGATION_EN = re.compile(
    r"\b(?:without|lacking|lacks|missing|never|(?:free|devoid) of|"
    r"no(?!\.|[- ](?:one|doubt|more than)\b)|not(?! only\b)"
    r"|(?:sleeve|handle|lid|face|head|arm|leg|wing|wire|border|shadow|seam|"
    r"back(?:ground)?)less|(?:sugar|rust|shadow|border|background)[- ]free)\b"
)
_NEGATION_ZH = re.compile(
    r"无|無|没|沒|未|没有|沒有|缺|不[带帶含装裝设設具留见見是会會用显顯着著戴加]|"
    r"禁止|禁用|免|秃|禿|空白|去掉|去除|省去|省略|少了|断了|斷了"
)

_NUMBERS = {
    "zero": 0, "one": 1, "single": 1, "two": 2, "pair": 2, "double": 2,
    "three": 3, "triple": 3, "four": 4, "five": 5, "six": 6, "seven": 7,
    "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "dozen": 12,
    "thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16, "seventeen": 17,
    "eighteen": 18, "nineteen": 19, "twenty": 20, "thirty": 30, "forty": 40,
    "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90,
}
_COUNTS_EN = re.compile(
    r"\b(?:[0-9]{1,4}|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[- ]"
    r"(?:one|two|three|four|five|six|seven|eight|nine)|" + "|".join(_NUMBERS) + r")\b"
)
_NON_COUNTS_EN = re.compile(
    r"\b(?:pair of (?:scissors|shears|pliers|tongs|trousers|pants|shorts|glasses|goggles)"
    r"|one of|one[- ]another|(?:three|3)[- ]quarters?|\d+/\d+)\b"
)
_ZH_DIGITS = {
    "零": 0, "〇": 0, "一": 1, "壹": 1, "二": 2, "贰": 2, "貳": 2, "两": 2, "兩": 2,
    "三": 3, "叁": 3, "參": 3, "四": 4, "肆": 4, "五": 5, "伍": 5, "六": 6, "陆": 6,
    "陸": 6, "七": 7, "柒": 7, "八": 8, "捌": 8, "九": 9, "玖": 9,
}
_ZH_UNITS = {"十": 10, "拾": 10, "百": 100, "佰": 100, "千": 1000, "仟": 1000}
_COUNTS_ZH = re.compile(
    r"(?<![A-Za-z0-9])[0-9]{1,4}(?![A-Za-z0-9])|一[对對打副]|成[对對双雙]"
    r"|[" + "".join(_ZH_DIGITS) + "".join(_ZH_UNITS) + r"]+"
    r"|[双雙俩倆仨单單](?![色方词詞调調纯純独獨项項元])"
)
_COUNT_PHRASES_ZH = {
    "一对": 2, "一對": 2, "一副": 2, "成对": 2, "成對": 2, "一打": 12, "成双": 2, "成雙": 2,
    "双": 2, "雙": 2, "俩": 2, "倆": 2, "仨": 3, "单": 1, "單": 1,
}

_HAN = r"\u3400-\u9fff\U00020000-\U000323af"
_HAN_CHAR = re.compile(f"[{_HAN}]")
_CONTENT = re.compile(f"[{_HAN}A-Za-z0-9]")
_LATIN = re.compile(r"(?<![A-Za-z0-9])[0-9]*[A-Za-z][A-Za-z0-9]*")
_ACRONYMS = frozenset(
    "AI AR CPU CRT CSS DJ DVD GPU HD HP HUD ID LCD LED MIDI MP NPC PC RGB RPG SD TV UI USB UV VHS VR XP 2D 3D".split()
)
_WORDS = re.compile(r"[a-z0-9]+")
_HARD_BREAK = re.compile(r"(?<!\d)\.|\.(?!\d)|[!?;]+|\n+")
_DETAIL = re.compile(r"[,;!?]|\b(?:with|without|featuring|holding|wearing|and)\b")
_ZH_BREAK = re.compile(r"[，。；！？、：,.!?;:\n]+")
_REPEATED = re.compile(rf"([{_HAN}])\1{{2,}}|([{_HAN}]{{2,20}})\2")
_DASHES = str.maketrans("‐‑‒–—−’⁄", "------'/")


def _normalize(text):
    return normalize("NFKC", text).translate(_DASHES).strip()


def _missing_feature(rules, english, chinese):
    source, targets = rules
    return any(not targets[match.lastgroup].search(chinese) for match in source.finditer(english))


def _color_source(english, subject):
    english = _COLOR_NAMES.sub(" ", english)
    # An ambiguous subject such as "orange" is meaningful as a noun. Preserve
    # an earlier occurrence in a phrase such as "orange orange slice".
    head = subject.split(" ", 1)[0]
    if head not in _AMBIGUOUS_COLOR_HEADS:
        return english
    start = english.rfind(subject)
    end = start + len(subject)
    if (start >= 0 and (start == 0 or not english[start - 1].isalnum())
            and (end == len(english) or not english[end].isalnum())
            and not re.match(r"[- ]colou?red\b", english[end:])):
        return english[:start] + " " + english[end:]
    return english


def _chinese_number(token):
    if token.isascii():
        return int(token)
    if token in _COUNT_PHRASES_ZH:
        return _COUNT_PHRASES_ZH[token]
    if len(token) > 8:
        return None
    total = digit = 0
    for char in token:
        if char in _ZH_UNITS:
            total += (digit or 1) * _ZH_UNITS[char]
            digit = 0
        else:
            digit = digit * 10 + _ZH_DIGITS[char]
    return total + digit


def _missing_quantity(english, chinese):
    english = _NON_COUNTS_EN.sub(" ", english)
    expected = set()
    for match in _COUNTS_EN.finditer(english):
        token = match.group()
        if token.isdigit():
            expected.add(int(token))
        else:
            expected.add(sum(_NUMBERS[word] for word in token.replace("-", " ").split()))
    if not expected:
        return False
    # A fraction in a view label is not evidence that a count was translated.
    quarter_view = _VIEWS[1]["three_quarter"]
    view_spans = [match.span() for match in quarter_view.finditer(chinese)]
    found = {
        _chinese_number(match.group()) for match in _COUNTS_ZH.finditer(chinese)
        if not any(start <= match.start() < end for start, end in view_spans)
    }
    return not expected.issubset(found)


def _missing_segment(english, chinese, han_count):
    word_count = len(_WORDS.findall(english))
    if word_count >= 5 and chinese.endswith(("…", "...")) and not english.endswith(("…", "...")):
        return True
    if word_count >= 5 and han_count <= max(3, word_count * 0.6):
        if word_count >= 8 or _DETAIL.search(english):
            return True
    if word_count < 4 or han_count > word_count * 0.85 or not _HARD_BREAK.search(english):
        return False
    source_lengths = [len(_WORDS.findall(part)) for part in _HARD_BREAK.split(english)]
    source_parts = sum(length >= 2 for length in source_lengths)
    target_parts = sum(bool(_HAN_CHAR.search(part)) for part in _ZH_BREAK.split(chinese))
    # Chinese can merge sentences. Require the short result to resemble the
    # length of one source segment before using the punctuation mismatch.
    return source_parts > max(1, target_parts) and han_count <= max(3, max(source_lengths) * 1.2)


def _residual_english(english, chinese, subject, han_count):
    tokens = _LATIN.findall(chinese)
    if not tokens:
        return False
    source_tokens = set(_LATIN.findall(english + " " + subject))
    for token in tokens:
        lower = token.lower()
        if token.upper() in _ACRONYMS and (token.isupper() or lower in source_tokens):
            continue
        if lower in source_tokens and (len(token) == 1 or any(char.isdigit() for char in token)):
            continue
        if len(token) == 1 and han_count:
            continue
        return True
    return not han_count and chinese.casefold() != english.strip()


def _repeated_chinese(chinese):
    if _REPEATED.search(chinese):
        return True
    previous = ""
    for part in _ZH_BREAK.split(chinese):
        part = part.strip()
        if part == previous and len(_HAN_CHAR.findall(part)) >= 2:
            return True
        if part:
            previous = part
    return False


def flags(en: str, zh: str, subject: str) -> list[str]:
    """Return stable, ordered warning codes for a single caption.

    Pass the English dataset subject, or an empty string if unavailable.
    Warnings suggest human review. An empty list means no heuristic fired.
    """
    chinese = _normalize(zh)
    if not _CONTENT.search(chinese):
        return ["empty_translation"]
    english = _normalize(en).casefold()
    subject = _normalize(subject).casefold()
    han_count = len(_HAN_CHAR.findall(chinese))
    warnings = []
    if _missing_segment(english, chinese, han_count):
        warnings.append("missing_segment")
    if _missing_feature(_COLORS, _color_source(english, subject), chinese):
        warnings.append("color")
    if _missing_feature(_PALETTES, english, chinese):
        warnings.append("palette")
    if _missing_feature(_VIEWS, english, chinese):
        warnings.append("viewpoint")
    without_views = _VIEWS[0].sub(" ", english)
    if _missing_quantity(_PALETTES[0].sub(" ", without_views), chinese):
        warnings.append("quantity")
    if _NEGATION_EN.search(english) and not _NEGATION_ZH.search(chinese):
        warnings.append("negation")
    if _missing_feature(_DIRECTIONS, without_views, chinese):
        warnings.append("direction")
    if _residual_english(english, chinese, subject, han_count):
        warnings.append("residual_english")
    if _repeated_chinese(chinese):
        warnings.append("repetition")
    return warnings

"""Exercise caption review signals without dataset or network access."""

import unittest

from pipeline.translation.caption_qa import flags


class CaptionQATest(unittest.TestCase):
    def test_empty_and_missing_segments(self):
        self.assertEqual(flags("wooden chest", " \u3000… ", "chest"), ["empty_translation"])
        cases = (
            ("wooden chest with iron bands", "木箱", "chest"),
            ("tall oak tower. A wagon waits at the stone gate.", "高大的橡木塔", "tower"),
            ("A brown dog. A cat.", "棕色狗", "dog"),
            ("a wooden sign beside a house", "屋子旁的木牌……", "sign"),
        )
        for source, translation, subject in cases:
            with self.subTest(source=source):
                self.assertIn("missing_segment", flags(source, translation, subject))
        self.assertEqual(flags("A cup is cracked. It is empty.", "破裂的空杯", "cup"), [])
        self.assertEqual(flags("A red cat. A blue dog.", "红猫和蓝狗", ""), [])
        self.assertEqual(flags("wooden chest with iron bands", "带铁箍的木箱", "chest"), [])
        self.assertEqual(flags("tall oak tower", "橡木塔", "tower"), [])

    def test_colors_and_palette(self):
        cases = (
            ("blue-and-red kite", "蓝色风筝", "kite", "color"),
            ("orange crystal shard", "晶体碎片", "crystal shard", "color"),
            ("gold double-ended spear", "双头长矛", "double-ended spear", "color"),
            ("pastel purple tornado", "紫色龙卷风", "tornado", "palette"),
            ("neon pink logo", "粉色标志", "logo", "palette"),
            ("gradient green glass", "绿色玻璃", "glass", "palette"),
            ("a grayscale landscape", "一幅风景", "landscape", "palette"),
        )
        for source, translation, subject, warning in cases:
            with self.subTest(source=source):
                self.assertIn(warning, flags(source, translation, subject))
        cases = (
            ("scarlet and golden banner", "赤金相间的旗帜", "banner"),
            ("an azure vial", "一瓶蔚蓝药水", "vial"),
            ("teal glass vase", "湖蓝玻璃花瓶", "vase"),
            ("violet cape", "丁香色斗篷", "cape"),
            ("orange robot head", "橘色机器人的头", "robot head"),
            ("pastel purple tornado", "淡紫色龙卷风", "tornado"),
            ("two-tone blue-and-white vase", "蓝底白纹的双拼花瓶", "vase"),
            ("grayscale landscape", "黑白风景", "landscape"),
            ("neon pink logo", "荧光粉色标志", "logo"),
            ("gradient blue-to-red glass", "由蓝转红的玻璃", "glass"),
            ("two-toned vase", "双色花瓶", "vase"),
            ("colorless glass", "透明玻璃", "glass"),
        )
        for source, translation, subject in cases:
            with self.subTest(source=source):
                self.assertEqual(flags(source, translation, subject), [])

    def test_subject_names_are_not_color_requirements(self):
        cases = (
            ("blacksmith", "铁匠", "blacksmith"),
            ("tiny bluebell", "小风铃草", "bluebell"),
            ("giant black widow spider", "巨型寡妇蛛", "black widow spider"),
            ("red panda", "小熊猫", "red panda"),
            ("giant orange", "巨型甜柑", "orange"),
            ("cream cheese", "奶酪", "cream cheese"),
            ("spinning top", "陀螺", "spinning top"),
            ("right-angled ruler", "直角尺", "ruler"),
        )
        for source, translation, subject in cases:
            with self.subTest(source=source):
                self.assertEqual(flags(source, translation, subject), [])
        self.assertEqual(flags("cream camel", "骆驼", "camel"), ["color"])
        self.assertEqual(flags("cream-colored jug", "罐子", "cream jug"), ["color"])
        self.assertEqual(flags("orange orange slice", "柑橘片", "orange slice"), [])
        self.assertEqual(flags("orange orange slice", "水果片", "orange slice"), ["color"])

    def test_counts_and_views(self):
        self.assertEqual(flags("three swords", "一把长剑", "sword"), ["quantity"])
        self.assertEqual(flags("twenty-one beads", "二十颗珠子", "bead"), ["quantity"])
        self.assertEqual(flags("three-quarter-view chest", "宝箱", "chest"), ["viewpoint"])
        self.assertEqual(flags("three-quarter view of a chest", "宝箱的侧视角", "chest"), ["viewpoint"])
        self.assertEqual(flags("top-down view of a red hut", "红色小屋的正面", "hut"), ["viewpoint"])
        self.assertEqual(flags("three keys in a 3/4 view", "四分之三视角的钥匙", "key"), ["quantity"])
        cases = (
            ("three-quarter-view knight", "斜前方视角的骑士", "knight"),
            ("¾-view chest", "四分之三视角的箱子", "chest"),
            ("knight viewed from above", "骑士俯瞰图", "knight"),
            ("three cakes", "３个蛋糕", "cake"),
            ("twenty one beads", "二十一颗珠子", "bead"),
            ("102 dots", "一百零二个圆点", "dot"),
            ("a pair of dice", "一副骰子", "dice"),
            ("tiny pair of scissors", "小剪刀", "scissors"),
            ("a double-ended spear", "双头长矛", "spear"),
            ("a three-tier cake", "三层蛋糕", "cake"),
        )
        for source, translation, subject in cases:
            with self.subTest(source=source):
                self.assertEqual(flags(source, translation, subject), [])

    def test_negation_and_direction(self):
        self.assertEqual(flags("bucket without a handle", "有提手的桶", "bucket"), ["negation"])
        self.assertEqual(flags("left arrow icon", "向右的箭头图标", "left arrow icon"), ["direction"])
        self.assertEqual(flags("mossy tower with snow on top", "积雪覆盖的苔藓塔楼", "tower"), ["direction"])
        cases = (
            ("bucket without a handle", "没装提手的桶", "bucket"),
            ("knight missing an arm", "少了一条胳膊的骑士", "knight"),
            ("right-facing knight", "骑士面朝右方", "knight"),
            ("cotton sweater with a front pocket", "前面有口袋的棉毛衣", "sweater"),
            ("no smoking sign", "禁止吸烟标志", "sign"),
            ("a stone cabin with snow on top", "屋顶积雪的石屋", "cabin"),
            ("no. 2 sign", "二号牌", "sign"),
        )
        for source, translation, subject in cases:
            with self.subTest(source=source):
                self.assertEqual(flags(source, translation, subject), [])

    def test_residual_english_and_repetition(self):
        self.assertEqual(flags("blue robot", "蓝色 ＲＯＢＯＴ", "robot"), ["residual_english"])
        self.assertEqual(flags("broken sword", "broken sword", "sword"), ["residual_english"])
        self.assertEqual(flags("red shield", "红色红色盾牌", "shield"), ["repetition"])
        self.assertEqual(flags("an apple", "苹果，苹果。", "apple"), ["repetition"])
        self.assertEqual(flags("star", "星星星", "star"), ["repetition"])
        self.assertEqual(flags("USB drive", "USB 随身碟", "drive"), [])
        self.assertEqual(flags("B52 plane", "B52 飞机", "plane"), [])
        self.assertEqual(flags("3D model of an X sign", "X形标志的3D模型", "sign"), [])
        self.assertEqual(flags("shimmering stars", "闪闪发光的星星", "star"), [])

    def test_combined_warning_order_and_optional_subject(self):
        self.assertEqual(
            flags("three red kites facing right", "绿色 kite，朝左，朝左", ""),
            ["color", "quantity", "direction", "residual_english", "repetition"],
        )
        self.assertEqual(flags("", "木箱", ""), [])

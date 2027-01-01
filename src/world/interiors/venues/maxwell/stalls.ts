// Stall number | Chinese name | English name | kind. From OpenStreetMap (ODbL); 53, 61 and 66 follow photographed signs; 33, 44, 49 and 52 follow current listings. Empty names are shuttered.
export const STALLS = `1|麦士威|No. 1 Maxwell|rice
2|冰沙漿果|Chendol Coconut Dessert|dessert
3|小妹茶室|Xiao Mei Cafe|drink
4|老娘惹|Old Nyonya|rice
5|洪家福州蠔饼|Maxwell Fuzhou Oyster Cake|snack
6|福記魚丸雲吞麵|Fishball Wonton Mee|noodle
7|阿仔海南雞飯|Ah Tai Hainanese Chicken Rice|chicken
8|傳統咖啡麵包|Coffee & Bread|drink
9|甜品冰屋|ICE Dessert|dessert
10|天天海南雞飯|Tian Tian Chicken Rice|chicken
11|天天海南雞飯|Tian Tian Chicken Rice|chicken
12|一豆|One Soy|dessert
13|天記粥品|Porridge|porridge
14|泉源林記生菓汁|Quan Yuan Fruit Juice|drink
15|南洋真寶|Straits Authentic|rice
16|健康豆|Healthy Bean|drink
17|東風發|Tong Fong Fatt Chicken Rice|chicken
18|18經濟美食|Economical Delights|rice
19|東方|Oriental Stall|rice
20|佳樂家|Jia Le Jia|rice
21|永香茶室|En Hiang Beverages|drink
22|莆田美食|Putian Cuisine|rice
23||Aoy's Thai|spice
24|好滋味海南雞扒|Hainanese Chicken Chop|rice
25|紅炆羊肉湯|Hong Wen Mutton Soup|soup
26|福来魚圓面|Teochew Fishball Mee|noodle
27|和平茶室|Ho Peng Coffee Stall|drink
28|中國街鹹煎餅|Hum Jin Pang|snack
29|古早美味|Traditional Delight|rice
30|湖景金香蕉炸|Lakeview Kim Goreng Pisang|snack
31|興興 木薯糕|Tapioca Cake|rice
32|小漁村|Fish Village|rice
33||Welcome Ren Min|drink
34|麥士威|Maxwell Drinks|drink
35|濱海南美食|Marina South Delicious Food|rice
36|海南雞飯|Uncle Louis Famous Chicken Rice|chicken
37|旺得福|Wonderful|rice
38|||
39||K3 Cafe|drink
40|麦士威海南雞飯|Maxwell Hainanese Chicken Rice|chicken
41|鼎鼎红麻辣香锅|Mala Xiang Guo|spice
42||Baguette Huong Viet|snack
43|鹵莊鹵肉飯|Bold Braised|rice
44||SJ Nasi Lemak|spice
45|和記粥||porridge
46|品源|Fish Soup & Fried Noodles|soup
47|順美咖啡室|Soon Li Coffee Shop|drink
48||Just Waffle|dessert
49|真味|Korean Cuisine|rice
50||Juice Farm|drink
51|瑞珍|Swee Ting|rice
52|聚福坊|Ju Fu Fang|rice
53|炒粿条 炒虾面 蚝煎 菜头粿|Fried Kway Teow · Fried Prawn Mee · Fried Oyster · Carrot Cake|rice
54|真真粥品|Zhen Zhen Porridge|porridge
55|日新糕粿美食|Ri Xin Snack Delights|snack
56|薄餅|Rojak & Popiah|snack
57|中國街花生湯|Peanuts Soup|dessert
58|順興飲品|Soon Heng|drink
59|傳統味魚圓面|Fishball Noodle|noodle
60||Somerset Delicacies|rice
61||Maxwell Masala|spice
62|江南味道||rice
63|老火湯|Maxwell Herb Soup|soup
64||Our Kitchen Thai Food|spice
65|新鮮果汁|Fresh Fruit Juice|drink
66|一家潮州魚粥麵|Teochew Fish Porridge|porridge
67||Traditional Family Cuisine|rice
68|||
69||Pakistani Dum Biryani|spice
70|原味鮮湯|Original Soup|soup
71|福順錦記|Fook Seng Kam Kee|rice
72|喜迎客||rice
73|蛋佬|Danla Scrambled Egg Rice|rice
74|潮州魚圓面|Teo Chew Fishball Noodle|noodle
75|飲品|Hu Ru Beverages|drink
76|海蘭板麵魚湯|Pan Mee Fish Soup|soup
77|金華魚頭米粉|Jin Hua Fish Head Bee Hoon|soup
78||Maxwell Satay|spice
79|||
80||Alipapa Briyani|spice
81|三多餃子|Sunto Gyoza|noodle
82||North & South Indian|spice
83||Avoca Broo|drink
84|興興海南雞飯|Heng Heng Hainanese Chicken|chicken
85||Sisaket Thai Food|spice
86||Sultan Kebab|spice
87|四川菜館|Sichuan Cuisine|spice
88||Coffee Queen|drink
89|南京街肉骨茶|Nanking Street Bak Kut Teh|soup
90|五十年代|The 1950's Coffee|drink
91|老伴豆花|Lao Ban Soya Beancurd|dessert
92|同心居|Shanghai Tim-Sum|noodle
93|亚忠燒臘麵|Ah Zhong Roasted Delights|noodle
94|夜来香|Ye Lai Xiang Tasty Barbecue|rice
95|開心美食|Happy Food|rice
96|喜多多|Xi Duo Duo|rice
97|合記五香貫腸|Ngoh Hiang|snack
98||Hello Banhmi|snack
99||Mr. Appam|dessert
100||The Green Leaf|snack
101|富城薄餅|Fortune Popiah|snack
102||SMH|drink
103||Hajmeer Kwaja Muslim Food|spice`.split('\n').map((l) => { const [n, zh, en, kind] = l.split('|'); return { n: Number(n), zh, en, kind }; });

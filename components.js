/* Curated teaching set, not an exhaustive etymological dictionary.
 Components are visual cues; dictionary radical need not be semantic. */
window.HSKComponents=(()=>{
const raw=`一|yī|um; traço horizontal
丨|gǔn|traço vertical
丶|zhǔ|ponto
丿|piě|traço inclinado
乙|yǐ|segundo; traço curvo
亅|jué|gancho
二|èr|dois
亠|tóu|cobertura
人|rén|pessoa|亻
儿|ér|pernas; criança
入|rù|entrar
八|bā|oito; separar
冂|jiōng|moldura aberta
冖|mì|cobertura
冫|bīng|gelo
几|jī|mesa pequena
凵|kǎn|recipiente aberto
刀|dāo|faca|刂
力|lì|força
勹|bāo|envolver
匕|bǐ|colher; punhal
匚|fāng|caixa aberta
十|shí|dez
卜|bǔ|adivinhação
卩|jié|selo; joelho
厂|hǎn|penhasco
厶|sī|privado
又|yòu|mão direita; outra vez
口|kǒu|boca
囗|wéi|recinto
土|tǔ|terra
士|shì|erudito
夂|zhǐ|pé voltado para baixo
夕|xī|anoitecer
大|dà|grande
女|nǚ|mulher
子|zǐ|filho
宀|mián|telhado
寸|cùn|polegada chinesa
小|xiǎo|pequeno|⺌
尢|wāng|perna torta
尸|shī|corpo
山|shān|montanha
巛|chuān|rio|川
工|gōng|trabalho
己|jǐ|si mesmo
巾|jīn|tecido
干|gān|seco; escudo
幺|yāo|pequeno
广|yǎn|abrigo
廴|yǐn|passo longo
廾|gǒng|duas mãos
弋|yì|flecha com cordão
弓|gōng|arco
彐|jì|focinho; mão estilizada|彑
彡|shān|traços ornamentais
彳|chì|passo curto
心|xīn|coração|忄,⺗
戈|gē|alabarda
戶|hù|porta|户
手|shǒu|mão|扌
支|zhī|ramo
攴|pū|golpear|攵
文|wén|escrita
斗|dǒu|medida; concha
斤|jīn|machado; unidade de peso
方|fāng|quadrado; direção
日|rì|sol; dia
曰|yuē|dizer
月|yuè|lua; mês
木|mù|madeira; árvore
欠|qiàn|bocejar; dever
止|zhǐ|parar; pé
歹|dǎi|restos; morte
殳|shū|arma; golpe
母|mǔ|mãe|毋
比|bǐ|comparar
毛|máo|pelo
氏|shì|clã
气|qì|vapor
水|shuǐ|água|氵,氺
火|huǒ|fogo|灬
爪|zhǎo|garra|爫
父|fù|pai
片|piàn|fatia
牙|yá|dente
牛|niú|boi|牜
犬|quǎn|cão|犭
玉|yù|jade|王
瓜|guā|melão
瓦|wǎ|telha
甘|gān|doce
生|shēng|nascer
用|yòng|usar
田|tián|campo
疋|pǐ|pé; rolo de tecido
疒|nè|doença
癶|bō|pés afastados
白|bái|branco
皮|pí|pele
皿|mǐn|recipiente
目|mù|olho
矛|máo|lança
矢|shǐ|flecha
石|shí|pedra
示|shì|altar; mostrar|礻
禾|hé|cereal
穴|xué|caverna
立|lì|ficar de pé
竹|zhú|bambu|⺮
米|mǐ|arroz cru
糸|mì|fio de seda|纟
缶|fǒu|vasilha
网|wǎng|rede|罒
羊|yáng|ovelha|⺶
羽|yǔ|pena; asa
老|lǎo|velho|耂
耳|ěr|orelha
肉|ròu|carne|⺼
臣|chén|ministro
自|zì|si mesmo; nariz
至|zhì|chegar
舌|shé|língua
舟|zhōu|barco
色|sè|cor
艸|cǎo|erva|艹
虍|hū|tigre
虫|chóng|inseto
血|xuè|sangue
行|xíng|andar
衣|yī|roupa|衤
西|xī|oeste|覀
見|jiàn|ver|见
角|jiǎo|chifre
言|yán|fala|讠
谷|gǔ|vale
豆|dòu|feijão
豕|shǐ|porco
貝|bèi|concha; riqueza|贝
赤|chì|vermelho
走|zǒu|andar; correr
足|zú|pé|⻊
身|shēn|corpo
車|chē|veículo|车
辛|xīn|picante
辰|chén|tempo; quinto ramo
辵|chuò|andar|辶
邑|yì|cidade|阝
酉|yǒu|vaso de vinho
金|jīn|metal; ouro|钅
長|cháng|longo|长
門|mén|porta|门
阜|fù|colina|阝
隹|zhuī|ave de cauda curta
雨|yǔ|chuva
青|qīng|azul; verde
非|fēi|não
面|miàn|face
革|gé|couro
音|yīn|som
頁|yè|cabeça; página|页
風|fēng|vento|风
食|shí|comida|饣
馬|mǎ|cavalo|马
魚|yú|peixe|鱼
鳥|niǎo|ave|鸟
鹿|lù|cervo
麥|mài|trigo|麦
麻|má|cânhamo
黄|huáng|amarelo
黑|hēi|preto
鼠|shǔ|rato
鼻|bí|nariz
齒|chǐ|dente|齿
龍|lóng|dragão|龙
龜|guī|tartaruga|龟`;
const deck=raw.split('\n').map(x=>{let [h,py,pt,variants='']=x.split('|');return {h,py,pt,variants:variants.split(',').filter(Boolean)}});
/* Radical/component order in parentheses: first item dictionary radical;
 visual components after colon. No claim that these are historical origins. */
const lines=`你 亻 亻 尔
他 亻 亻 也
她 女 女 也
们 亻 亻 门
們 亻 亻 門
好 女 女 子
妈 女 女 马
媽 女 女 馬
姐 女 女 且
妹 女 女 未
姓 女 女 生
字 子 宀 子
学 子 ⺍ 冖 子
學 子 臼 冖 子
安 宀 宀 女
家 宀 宀 豕
室 宀 宀 至
客 宀 宀 各
定 宀 宀 疋
完 宀 宀 元
明 日 日 月
晴 日 日 青
暗 日 日 音
晚 日 日 免
时 日 日 寸
時 日 日 寺
昨 日 日 乍
星 日 日 生
早 日 日 十
春 日 𡗗 日
是 日 日 疋
林 木 木 木
森 木 木 木 木
休 亻 亻 木
体 亻 亻 本
本 木 木 一
村 木 木 寸
树 木 木 又 寸
校 木 木 交
杯 木 木 不
机 木 木 几
機 木 木 幾
桥 木 木 乔
想 心 相 心
思想 心 田 心
思 心 田 心
忘 心 亡 心
忙 忄 忄 亡
怕 忄 忄 白
快 忄 忄 夬
情 忄 忄 青
性 忄 忄 生
懂 忄 忄 董
恨 忄 忄 艮
惊 忄 忄 京
愛 心 爫 冖 心 夂
爱 爫 爫 冖 友
河 氵 氵 可
海 氵 氵 每
湖 氵 氵 胡
清 氵 氵 青
洗 氵 氵 先
没 氵 氵 殳
法 氵 氵 去
江 氵 氵 工
洋 氵 氵 羊
流 氵 氵 㐬
油 氵 氵 由
汽 氵 氵 气
池 氵 氵 也
淡 氵 氵 炎
游 氵 氵 斿
酒 氵 氵 酉
吃 口 口 乞
喝 口 口 曷
叫 口 口 丩
吗 口 口 马
嗎 口 口 馬
呢 口 口 尼
吧 口 口 巴
唱 口 口 昌
听 口 口 斤
味 口 口 未
咬 口 口 交
喂 口 口 畏
问 门 门 口
問 門 門 口
间 门 门 日
間 門 門 日
闪 门 门 人
閃 門 門 人
说 讠 讠 兑
說 言 言 兌
话 讠 讠 舌
語 言 言 吾
语 讠 讠 吾
请 讠 讠 青
請 言 言 青
读 讠 讠 卖
讀 言 言 賣
讲 讠 讠 井
认 讠 讠 人
记 讠 讠 己
谢 讠 讠 射
打 扌 扌 丁
找 扌 扌 戈
把 扌 扌 巴
拉 扌 扌 立
推 扌 扌 隹
拿 手 合 手
接 扌 扌 妾
提 扌 扌 是
拍 扌 扌 白
持 扌 扌 寺
做 亻 亻 故
住 亻 亻 主
作 亻 亻 乍
信 亻 亻 言
但 亻 亻 旦
位 亻 亻 立
伯 亻 亻 白
低 亻 亻 氐
你 亻 亻 尔
件 亻 亻 牛
伙 亻 亻 火
伴 亻 亻 半
倒 亻 亻 到
到 刂 至 刂
别 刂 另 刂
刻 刂 亥 刂
利 刂 禾 刂
对 寸 又 寸
寺 寸 土 寸
过 辶 辶 寸
近 辶 辶 斤
远 辶 辶 元
進 辶 辶 隹
进 辶 辶 井
道 辶 辶 首
这 辶 辶 文
那 阝 那
都 阝 者 阝
部 阝 咅 阝
院 阝 阝 完
阳 阝 阝 日
阴 阝 阝 月
跑 足 足 包
路 足 足 各
跳 足 足 兆
跟 足 足 艮
睡 目 目 垂
眼 目 目 艮
睛 目 目 青
看 目 手 目
盯 目 目 丁
饭 饣 饣 反
饭 饣 饣 反
飯 食 食 反
饮 饣 饣 欠
饿 饣 饣 我
馆 饣 饣 官
钱 钅 钅 戋
铁 钅 钅 失
钟 钅 钅 中
银 钅 钅 艮
红 纟 纟 工
绿 纟 纟 录
给 纟 纟 合
纸 纟 纟 氏
级 纟 纟 及
经 纟 纟 𢀖
线 纟 纟 戋
猫 犭 犭 苗
狗 犭 犭 句
狼 犭 犭 良
猪 犭 犭 者
独 犭 犭 虫
病 疒 疒 丙
痛 疒 疒 甬
疼 疒 疒 冬
痒 疒 疒 羊
花 艹 艹 化
草 艹 艹 早
茶 艹 艹 人 木
菜 艹 艹 采
药 艹 艹 约
蓝 艹 艹 监
苦 艹 艹 古
落 艹 艹 洛
苗 艹 艹 田
节 艹 艹 卩
笑 竹 ⺮ 夭
笔 竹 ⺮ 毛
笨 竹 ⺮ 本
第 竹 ⺮ 弟
答 竹 ⺮ 合
等 竹 ⺮ 寺
算 竹 ⺮ 目 廾
筷 竹 ⺮ 快
雪 雨 雨 彐
雷 雨 雨 田
雾 雨 雨 务
零 雨 雨 令
男 田 田 力
加 力 力 口
动 力 云 力
動 力 重 力
功 力 工 力
和 口 禾 口
秋 禾 禾 火
种 禾 禾 中
科 禾 禾 斗
程 禾 禾 呈
香 香 禾 日
秋 禾 禾 火
粉 米 米 分
粮 米 米 良
糖 米 米 唐
猜 犭 犭 青
请 讠 讠 青
睛 目 目 青
情 忄 忄 青
静 青 青 争
站 立 立 占
端 立 立 耑
联 耳 耳 关
闻 门 门 耳
聞 耳 門 耳
聽 耳 耳 王 十 目 心
取 又 耳 又
最 曰 曰 取
受 又 爫 冖 又
双 又 又 又
唱 口 口 昌
朋 月 月 月
服 月 月 卩 又
脸 月 月 佥
腿 月 月 退
脑 月 月 㐫
肚 月 月 土
肝 月 月 干
胖 月 月 半
脚 月 月 却
船 舟 舟 八 口
灯 火 火 丁
烧 火 火 尧
炒 火 火 少
烟 火 火 因
热 灬 执 灬
照 灬 昭 灬
点 灬 占 灬
然 灬 月 犬 灬
城 土 土 成
地 土 土 也
坐 土 人 人 土
场 土 土 𠃓
块 土 土 夬
墙 土 土 啬
坏 土 土 不
垃 土 土 立
圾 土 土 及
坏 土 土 不
困 囗 囗 木
国 囗 囗 玉
國 囗 囗 或
回 囗 囗 口
围 囗 囗 韦
園 囗 囗 袁
园 囗 囗 元
因 囗 囗 大
图 囗 囗 冬`;
const decomposition={};for(const line of lines.split('\n')){let [h,rad,...parts]=line.split(' ');if(h.length===1&&parts.length>1)decomposition[h]={rad,parts}}
const byGlyph=new Map();for(const item of deck){byGlyph.set(item.h,item);for(const v of item.variants)if(v!=='阝')byGlyph.set(v,item)}
return {deck,decomposition,byGlyph};
})();

// ESPN soccer team IDs. Unmapped clubs keep the provider name.
export const teamNames = new Map([
  ['83', '巴塞罗那'], // Barcelona
  ['85', '塞尔塔'], // Celta Vigo
  ['86', '皇家马德里'], // Real Madrid
  ['87', '桑坦德竞技'], // Racing Santander
  ['88', '西班牙人'], // Espanyol
  ['89', '皇家社会'], // Real Sociedad
  ['90', '拉科鲁尼亚'], // Deportivo
  ['93', '毕尔巴鄂竞技'], // Athletic Club
  ['94', '瓦伦西亚'], // Valencia
  ['96', '阿拉维斯'], // Alavés
  ['97', '奥萨苏纳'], // Osasuna
  ['99', '马拉加'], // Málaga
  ['101', '巴列卡诺'], // Rayo Vallecano
  ['102', '比利亚雷亚尔'], // Villarreal
  ['103', 'AC米兰'], // AC Milan
  ['104', '罗马'], // AS Roma
  ['105', '亚特兰大'], // Atalanta
  ['107', '博洛尼亚'], // Bologna
  ['109', '佛罗伦萨'], // Fiorentina
  ['110', '国际米兰'], // Internazionale
  ['111', '尤文图斯'], // Juventus
  ['112', '拉齐奥'], // Lazio
  ['113', '莱切'], // Lecce
  ['114', '那不勒斯'], // Napoli
  ['115', '帕尔马'], // Parma
  ['118', '乌迪内斯'], // Udinese
  ['122', '科隆'], // FC Cologne
  ['124', '多特蒙德'], // Borussia Dortmund
  ['125', '法兰克福'], // Eintracht Frankfurt
  ['126', '弗赖堡'], // SC Freiburg
  ['127', '汉堡'], // Hamburg SV
  ['131', '勒沃库森'], // Bayer Leverkusen
  ['132', '拜仁慕尼黑'], // Bayern Munich
  ['133', '沙尔克04'], // Schalke 04
  ['134', '斯图加特'], // VfB Stuttgart
  ['137', '云达不来梅'], // Werder Bremen
  ['160', '巴黎圣日耳曼'], // Paris Saint-Germain
  ['166', '里尔'], // Lille
  ['167', '里昂'], // Lyon
  ['169', '雷恩'], // Stade Rennais
  ['170', '特鲁瓦'], // Troyes
  ['172', '欧塞尔'], // AJ Auxerre
  ['174', '摩纳哥'], // AS Monaco
  ['175', '朗斯'], // Lens
  ['176', '马赛'], // Marseille
  ['179', '图卢兹'], // Toulouse
  ['180', '斯特拉斯堡'], // Strasbourg
  ['239', '都灵'], // Torino
  ['243', '塞维利亚'], // Sevilla
  ['244', '皇家贝蒂斯'], // Real Betis
  ['268', '门兴格拉德巴赫'], // Borussia Mönchengladbach
  ['273', '洛里昂'], // Lorient
  ['306', '赫尔城'], // Hull City
  ['314', '林肯城'], // Lincoln City
  ['318', '斯旺西'], // Swansea City
  ['331', '布莱顿'], // Brighton & Hove Albion
  ['333', '布里斯托尔城'], // Bristol City
  ['334', '女王公园巡游者'], // Queens Park Rangers
  ['336', '斯托克城'], // Stoke City
  ['337', '布伦特福德'], // Brentford
  ['347', '加的夫城'], // Cardiff City
  ['349', '伯恩茅斯'], // AFC Bournemouth
  ['352', '雷克瑟姆'], // Wrexham
  ['357', '利兹联'], // Leeds United
  ['358', '博尔顿'], // Bolton Wanderers
  ['359', '阿森纳'], // Arsenal
  ['360', '曼联'], // Manchester United
  ['361', '纽卡斯尔联'], // Newcastle United
  ['362', '阿斯顿维拉'], // Aston Villa
  ['363', '切尔西'], // Chelsea
  ['364', '利物浦'], // Liverpool
  ['365', '布莱克本'], // Blackburn Rovers
  ['366', '桑德兰'], // Sunderland
  ['367', '热刺'], // Tottenham Hotspur
  ['368', '埃弗顿'], // Everton
  ['369', '米德尔斯堡'], // Middlesbrough
  ['370', '富勒姆'], // Fulham
  ['371', '西汉姆联'], // West Ham United
  ['372', '查尔顿'], // Charlton Athletic
  ['373', '伊普斯维奇'], // Ipswich Town
  ['374', '德比郡'], // Derby County
  ['376', '南安普顿'], // Southampton
  ['379', '伯恩利'], // Burnley
  ['380', '狼队'], // Wolverhampton Wanderers
  ['381', '诺维奇'], // Norwich City
  ['382', '曼城'], // Manchester City
  ['383', '西布朗'], // West Bromwich Albion
  ['384', '水晶宫'], // Crystal Palace
  ['385', '朴茨茅斯'], // Portsmouth
  ['388', '考文垂'], // Coventry City
  ['391', '米尔沃尔'], // Millwall
  ['392', '伯明翰'], // Birmingham City
  ['393', '诺丁汉森林'], // Nottingham Forest
  ['394', '普雷斯顿'], // Preston North End
  ['395', '沃特福德'], // Watford
  ['398', '谢菲尔德联'], // Sheffield United
  ['437', '波尔图'], // FC Porto
  ['552', '马里迪莫'], // Maritimo
  ['598', '柏林联合'], // 1. FC Union Berlin
  ['1068', '马德里竞技'], // Atlético Madrid
  ['1538', '莱万特'], // Levante
  ['1929', '本菲卡'], // Benfica
  ['2250', '葡萄牙体育'], // Sporting CP
  ['2502', '尼斯'], // Nice
  ['2572', '科莫'], // Como
  ['2697', '勒芒'], // Le Mans
  ['2922', '赫塔费'], // Getafe
  ['2925', '卡利亚里'], // Cagliari
  ['2950', '美因茨'], // Mainz
  ['2994', '布拉加'], // Braga
  ['3236', '勒阿弗尔'], // Le Havre AC
  ['3263', '热那亚'], // Genoa
  ['3307', '帕德博恩'], // SC Paderborn 07
  ['3472', '马德拉国民'], // C.D. Nacional
  ['3696', '莫雷拉人'], // Moreirense
  ['3699', '吉维森特'], // Gil Vicente
  ['3751', '埃尔切'], // Elche
  ['3822', '里奥阿维'], // Rio Ave
  ['3841', '奥格斯堡'], // FC Augsburg
  ['3997', '萨索洛'], // Sassuolo
  ['4007', '蒙扎'], // Monza
  ['4057', '弗罗西诺内'], // Frosinone
  ['5309', '吉马良斯'], // Vitória de Guimaraes
  ['5321', '阿德莱德联'], // Adelaide United FC
  ['5322', '珀斯光荣'], // Perth Glory FC
  ['5323', '纽卡斯尔喷气机'], // Newcastle Jets
  ['5325', '中央海岸水手'], // Central Coast Mariners FC
  ['5326', '布里斯班狮吼'], // Brisbane Roar FC
  ['5327', '悉尼FC'], // Sydney FC
  ['5328', '墨尔本胜利'], // Melbourne Victory
  ['6851', '巴黎FC'], // Paris FC
  ['6997', '布雷斯特'], // Brest
  ['7868', '昂热'], // Angers
  ['7911', '霍芬海姆'], // TSG Hoffenheim
  ['8352', '惠灵顿凤凰'], // Wellington Phoenix
  ['10388', '埃弗斯堡'], // SV Elversberg
  ['11143', '墨尔本城'], // Melbourne City FC
  ['11420', '莱比锡'], // RB Leipzig
  ['12215', '圣克拉拉'], // Santa Clara
  ['12216', '埃斯托里尔'], // Estoril
  ['12698', '法马利康'], // FC Famalicao
  ['13696', '西悉尼流浪者'], // Western Sydney Wanderers FC
  ['15784', '阿罗卡'], // Arouca
  ['17530', '威尼斯'], // Venezia
  ['19340', '麦克阿瑟FC'], // Macarthur FC
  ['21581', '卡萨皮亚'], // Casa Pia
  ['21607', '维塞乌学院'], // Académico de Viseu
  ['21610', '阿马多拉之星'], // Estrela
  ['21613', '阿尔韦卡'], // Alverca
  ['22344', '奥克兰FC'], // Auckland FC
])

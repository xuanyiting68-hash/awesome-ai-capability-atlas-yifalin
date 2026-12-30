"""Transparent keyword rules: which sectors a headline belongs to and which generic reading applies.

No model is involved. Everything here is an automatic reading of the title and excerpt, and the page
labels it that way, apart from the source facts.
"""
import re

SECTORS={
"s01":r"银行|金融|贷款|信贷|存款|人民币|货币政策|支付结算|反洗钱|普惠金融|\bbanks?\b|\bbanking\b",
"s02":r"证券|证监会|基金|期货|上市公司|资本市场|股市|A股|沪深|IPO|投资者|资管|债券|\bsecurities\b|\bSEC\b",
"s03":r"保险|理赔|精算|\binsurance\b",
"s04":r"医疗|医院|医生|患者|诊疗|卫生健康|医保|护理|临床|\bhealth ?care\b|\bmedical\b|\bhospitals?\b|\bclinical\b",
"s05":r"药品|新药|制药|医药|生物技术|疫苗|药监|医疗器械|\bdrugs?\b|\bpharma|\bbiotech|\bvaccines?\b|\bbiolog",
"s06":r"中小学|义务教育|基础教育|幼儿园|学前教育|高中|教师|课后服务|\bK-?12\b|\bteachers?\b",
"s07":r"高校|大学|高等教育|科研|研究生|博士|学术|自然科学基金|\buniversit|\bresearchers\b",
"s08":r"职业教育|职业技能|技能培训|培训机构|技能人才|职业院校|继续教育|终身学习|职业资格|技术资格|职称|\bworkforce\b|\bupskill",
"s09":r"制造|工业|工厂|机器人|机床|装备|智能工厂|\bmanufactur|\brobot|\bfactor(?:y|ies)\b",
"s10":r"汽车|新能源车|智能网联|自动驾驶|动力电池|车企|智驾|\bautomotive\b|\bvehicles?\b|\bself-driving\b",
"s11":r"建筑|工程建设|施工|招标投标|招投标|造价|住建|城市更新|\bconstruction\b",
"s12":r"房地产|楼市|住房|物业|公积金|商品房|房价|租赁住房|老旧小区|购房|\bhousing\b|\breal estate\b",
"s13":r"零售|门店|商超|超市|消费品|以旧换新|促消费|便利店|社会消费品|内需|商圈|\bretail",
"s14":r"电商|跨境|外贸|进出口|关税|直播带货|网络交易|海关|出口管制|\be-?commerce\b|\btariffs?\b|\bexports?\b",
"s15":r"物流|快递|仓储|邮政|货运|供应链|冷链|\blogistics\b|\bsupply chain",
"s16":r"交通运输|铁路|公路|民航|航空|网约车|出行|地铁|港口|航运|低空经济|\btransport|\bairlines?\b|\baviation\b",
"s17":r"农业|农村|粮食|种植|养殖|农产品|乡村|种子|农药|化肥|生猪|\bagricultur|\bfarm",
"s18":r"能源|电力|电网|光伏|风电|储能|核电|煤炭|石油|天然气|油价|成品油|\benergy\b|\belectric(?:ity|al grid)\b",
"s19":r"矿业|矿山|矿产|稀土|采矿|钢铁|有色金属|新材料|勘查|\bmining\b|\bminerals?\b|\brare earth",
"s20":r"生态环境|生态保护|生态文明|生态修复|环境保护|环境治理|环保|碳排放|零碳|碳市场|双碳|绿色低碳|污染|\bclimate\b|\b(?:low-)?carbon (?:emission|market|neutral)|\benvironmental\b|\bemissions\b",
"s21":r"法律|法院|律师|司法|仲裁|立法|合规|知识产权|诉讼|个人信息保护|数据安全|\bGDPR\b|\blawsuit|\bcopyright\b|\bcompliance\b|\bdata protection\b",
"s22":r"会计|税务|税收|增值税|个税|所得税|审计|发票|财政|\btax(?:es|ation)?\b|\baccounting\b|\bauditing\b",
"s23":r"就业|招聘|人力资源|社保|养老金|工资|劳动合同|人才|\bhiring\b|\bjobs\b|\blabor\b",
"s24":r"营商环境|企业管理|国资国企|国有企业|央企|民营经济|数字化转型|\bconsulting\b|\benterprises?\b",
"s25":r"政务|公共服务|政府采购|行政许可|数字政府|一网通办|社区治理|\bpublic sector\b|\bfederal agenc|\bgovernment\b",
"s26":r"新闻出版|出版|媒体|记者|报刊|图书|网络视听|内容标识|\bjournalis|\bpublish(?:er|ing)\b|\bnewsroom",
"s27":r"广告|营销|品牌|\badvertis|\bmarketing\b",
"s28":r"电影|影视|电视剧|游戏|动漫|短剧|综艺|演出|\bgames?\b|\bgaming\b|\bfilms?\b|\bmovies?\b",
"s29":r"旅游|文旅|餐饮|酒店|景区|旅客|食品安全|外卖|\btravel\b|\btourism\b|\brestaurants?\b|\bhotels?\b",
"s30":r"软件|网络安全|开源|漏洞|云计算|程序员|操作系统|源代码|写代码|算力|芯片|数据中心|\bsoftware\b|\bcyber|\bopen[- ]source\b|\bvulnerabilit|\bcoding\b|\bdevelopers?\b",
"s31":r"电信|通信|5G|6G|宽带|互联网|运营商|网信|卫星互联网|\btelecom|\bbroadband\b|\bspectrum\b",
"s32":r"中小企业|小微|个体工商户|个体户|创业|专精特新|\bsmall business",
}
SECTORS={k:re.compile(v,re.I) for k,v in SECTORS.items()}
AI=re.compile(r"人工智能|大模型|智能体|生成式|机器学习|深度学习|具身智能|AIGC|算法|(?<![A-Za-z])AI(?![A-Za-z])|(?<![A-Za-z])(?:A\.I\.|LLMs?|GPT|ChatGPT|Claude|Gemini|OpenAI|Anthropic|DeepSeek|Qwen)(?![A-Za-z])|千问|通义|豆包|文心|\bartificial intelligence\b|\bmachine learning\b",re.I)
# First match wins, most time-sensitive first.
SIGNALS=[
("comment",re.compile(r"征求意见|公开征集.{0,12}意见|意见稿|\brequest for (?:comment|information)|\bproposed rule|\bconsultation\b|\bcomment period",re.I)),
("apply",re.compile(r"^(?!.*(?:公示|名单|结果|不再|答记者问|解读)).*(?:申报|揭榜挂帅|遴选|开展.{0,18}试点工作|征集|专项资金|贴息|奖补|国补|补贴政策|\bfunding opportunit|\bgrant (?:program|competition)|\bcall for (?:proposals|evidence))",re.I)),
("enforce",re.compile(r"处罚|罚款|通报|查处|下架|违规|违法|召回|整治|约谈|曝光|警示|\bfin(?:es|ed)\b|\brecall|\bwarn(?:s|ing)\b|\bsettle|\bcharges\b|\bban(?:s|ned)?\b",re.I)),
("rule",re.compile(r"管理办法|暂行办法|实施办法|办法》|规定|条例|印发|通知|实施意见|指导意见|行动计划|实施方案|规划|标准|指南|施行|公告|目录|新规|技术规范|规范》|规范（|规范十条|规则|税则|\bfinal rule\b|\bguidance\b|\bguidelines?\b|\bregulation|\bstandards?\b")),
("release",re.compile(r"发布|推出|上线|开源|亮相|升级|\bintroduc|\blaunch|\breleas|\bannounc|\bnew model",re.I)),
("money",re.compile(r"融资|收购|并购|投资|上市|估值|\bacqui|\braises\b|\bfunding\b|\binvest",re.I)),
("data",re.compile(r"同比|环比|增长|下降|增速|指数|CPI|PMI|\d+(?:\.\d+)?%",re.I)),
]
NOISE=re.compile(r"党组|党委|党建|党史|巡视|会见|会晤|通电话|慰问|致电|贺电|贺信|唁电|任免|讣告|廉政|学习贯彻|主题教育|从严治党|违纪|被查|双开|公务员.{0,6}(?:面试|录用)|预算公开|决算公开|值班|联系我们|网站地图|无障碍|述评|情怀|学习领会|拟聘|公开招聘|来源：|看片会|培训班|举报电话|邮票")
# General news needs a business angle; otherwise local stories drown the sector pages.
BUSINESS=re.compile(r"产业|企业|市场|行业|经济|价格|政策|监管|投资|出口|进口|消费|平台|项目|标准|目录|规划|关税|集采|平均|利润|商户|行动计划|条例|新规")
AGENCY=re.compile(r"工业和信息化(?:部|领域)|网络安全和信息化")
SCORE={"comment":4,"apply":4,"rule":3,"enforce":2,"release":1,"money":1,"data":1,None:0}

def classify(title,excerpt,source):
    """Tags for one headline, or None when it has nothing to do with AI, a sector or a policy signal."""
    if NOISE.search(title): return None
    if source.get("require_ai") and not AI.search(title+" "+excerpt): return None
    policy=source["kind"]=="policy"; ai=bool(AI.search(title)) or source["kind"]=="ai"
    plain=AGENCY.sub(" ",title); matched=[k for k,p in SECTORS.items() if p.search(plain)]
    signal=next((name for name,p in SIGNALS if p.search(title)),None)
    if signal=="release" and not (ai and not policy): signal=None  # that reading is about products
    if source["kind"]=="news" and not (ai or matched and BUSINESS.search(title)): return None
    if policy and not (ai or matched or signal): return None
    score=SCORE[signal]+2*ai+policy
    return {"topic":"policy" if policy else "ai" if ai else "news","ai":ai,"sectors":sorted({*matched[:4],*source.get("sectors",[])}),"signal":signal,"score":score}

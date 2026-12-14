# Генерує тестове зображення таблиці «План за симптомами» і розкладку клітинок (для автотестів OCR)
import json, random
from PIL import Image, ImageDraw, ImageFont
G=['Ангіопротектори','Антигістамінні','Біль','Вітаміни','ВМП та Медтехніка','Гастро','Дерматологія','Діють на органи чуття','Допродаж залишків','Доступна терапія','Еректильна дисфункція','Застуда','Індивідуальне виготовлення','Метаболізм','Протимікробні','Протипаразитарні','Розчин внутрішньовенний','Серцево-судинні / Седативні','Урологія/Гінекологія','Фітотерапія']
random.seed(7)
plan=[random.randint(20,900)*100+random.choice([0,50]) for _ in G]; sales=[random.randint(5,700)*100+random.choice([0,25,75]) for _ in G]
def f(c): s=f"{c//100:,}".replace(',',' ')+f",{c%100:02d}"; return s
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',22); bold=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',22)
W,H=1400,60+34*22+20; im=Image.new('RGB',(W,H),'white'); d=ImageDraw.Draw(im)
cells=[]
def put(txt,x,y,fnt,right=None,kind=None,row=None):
    w=d.textlength(txt,font=fnt); x0=right-w if right else x
    d.text((x0,y),txt,fill='black',font=fnt); cells.append({'t':txt,'x0':x0,'y0':y,'x1':x0+w,'y1':y+28,'kind':kind,'row':row})
y=20; put('Макрогрупа',40,y,bold,kind='hname'); put('План, грн',700,y,bold,kind='hplan'); put('Продано аптекою',1000,y,bold,kind='hsales')
d.line((0,y+34,W,y+34),fill='gray')
for i,g in enumerate(G):
    y=60+34*i+10; put(g,40,y,font,kind='name',row=i); put(f(plan[i]),0,y,font,right=860,kind='plan',row=i); put(f(sales[i]),0,y,font,right=1210,kind='sales',row=i)
y=60+34*20+10; put('Разом',40,y,bold,kind='tname',row=-1); put(f(sum(plan)),0,y,bold,right=860,kind='tplan',row=-1); put(f(sum(sales)),0,y,bold,right=1210,kind='tsales',row=-1)
im.save('fixtures/table.png')
json.dump({'groups':G,'plan':plan,'sales':sales,'cells':cells,'w':W,'h':H},open('fixtures/table.json','w'),ensure_ascii=False)
print('ok',sum(plan),sum(sales))

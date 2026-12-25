#!/usr/bin/env python3
"""Build site/data/timber-january-2027.geojson.

January 2027 announced timber tracts (Hubbard County Jan 4 + DNR Bemidji
Jan 13 + DNR Central/Northwest sealed-bid Jan 20-21, 2027) mapped from their legal descriptions: each tract polygon is
the union of the PLSS aliquot parts / government lots named in the sale
appraisal, taken from BLM cadNSDI (PLSS Intersected layer). The polygon
is the legal-description unit, NOT the cutting boundary -- sale acres in
the appraisal are usually smaller. Tract definitions below were read
Dec 14, 2026 from the Hubbard CivicWeb packet (document 210628, scanned
appraisals) and the DNR appraisal PDFs (notices 4356/4357; Jan 20-21 tracts read Dec 21, 2026 from
notices 4352/4353/4409/4410 appraisal PDFs).

Also intersects each tract with site/data/trail-minnesota.geojson and
writes distance / crosses / chapter into the feature properties.
"""
import json, math, os, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BLM = ("https://gis.blm.gov/arcgis/rest/services/Cadastral/"
       "BLM_Natl_PLSS_CadNSDI/MapServer/3/query")

# unit spec: (sec, twp, rng, [parts]) part = QQ code (SWSE), half/quarter
# (S2SW, W2, NE4, S2), GLnn government lot, ALL whole section.
HUB = "Hubbard County"
DNRB = "MN DNR — Bemidji Area"
HUB_URL = "https://hubbardcounty.civicweb.net/document/210628/"
def dnr_url(folder, tract, appr):
    return ("https://webapps.dnr.state.mn.us/timber_sales_calendar/"
            "timber_sales_reports/" + urllib.parse.quote(folder) +
            f"/{tract}_{appr}.pdf")

# id, seller, auction, appraisal, acres_cut, cords, value, legal_text, units, url, note
TRACTS = [
 # Hubbard County, Mon Jan 4 2027 (tract no. = handwritten packet number)
 ("H01",HUB,"2027-01-04","TS240030-1",83.74,2660,38360.60,
  "S1/2 SW Sec 11; W1/2 Sec 14, T143N R32W (Lakeport)",
  [(11,143,32,["S2SW"]),(14,143,32,["W2"])],HUB_URL,""),
 ("H02",HUB,"2027-01-04","TS270013",72.75,2200,43450.00,
  "Sec 25, T139N R32W (Badoura) — parcel is the whole section",
  [(25,139,32,["ALL"])],HUB_URL,"Cut is 72.75 ac inside the section parcel."),
 ("H03",HUB,"2027-01-04","TS270007",57.39,1580,29750.90,
  "S1/2 SE, N1/2 SE, S1/2 NW1/4, S1/2 NE1/4, SW1/4 Sec 2, T143N R32W (Lakeport)",
  [(2,143,32,["SE4","S2NW","S2NE","SW4"])],HUB_URL,""),
 ("H04",HUB,"2027-01-04","TS250028-1",97.77,1300,19500.00,
  "Lots 5, 6, NE SW, N1/2 SE Sec 19; Lot 1 Sec 30, T145N R34W (Rockwood)",
  [(19,145,34,["GL05","GL06","NESW","N2SE"]),(30,145,34,["GL01"])],HUB_URL,""),
 ("H05",HUB,"2027-01-04","TS270012",53.25,1055,8565.00,
  "SW NE, S1/2 NW1/4, Lots 1-2, NW SE, SW1/4, S1/2 SE Sec 5, T144N R34W (Schoolcraft)",
  [(5,144,34,["SWNE","S2NW","GL01","GL02","NWSE","SW4","S2SE"])],HUB_URL,""),
 ("H06",HUB,"2027-01-04","TS250015-1",58.77,955,15405.00,
  "S1/2 NE, NE NE Sec 14; SE1/4 Sec 11; Lot 2 Sec 13, T143N R32W (Lakeport)",
  [(14,143,32,["S2NE","NENE"]),(11,143,32,["SE4"]),(13,143,32,["GL02"])],HUB_URL,""),
 ("H07",HUB,"2027-01-04","TS270010",27.94,940,17540.55,
  "NE SW, W1/2 SW, SE SW, SE1/4 Sec 29, T143N R33W (Hendrickson)",
  [(29,143,33,["SW4","SE4"])],HUB_URL,""),
 ("H08",HUB,"2027-01-04","TS260043-1",26.58,800,10032.60,
  "SE NW, S1/2 NE Sec 18, T144N R33W (Guthrie)",
  [(18,144,33,["SENW","S2NE"])],HUB_URL,""),
 ("H09",HUB,"2027-01-04","TS270006",59.84,675,13284.00,
  "SE SE, NE SE Sec 20; part Lot 6 Sec 21; Lake Paine Estates lots, T143N R34W (Lake George)",
  [(20,143,34,["SESE","NESE"]),(21,143,34,["GL06"])],HUB_URL,
  "Platted Lake Paine Estates lots not mapped; Sec 21 unit is part of Lot 6."),
 ("H10",HUB,"2027-01-04","TS270001",35.69,510,13678.20,
  "SE NE, Lot 2, NE SW, Lot 3 + SE NW, part SW NE, Lot 1 Sec 3, T143N R35W (Lake Alice)",
  [(3,143,35,["SENE","GL02","NESW","GL03","SENW","SWNE","GL01"])],HUB_URL,""),
 ("H11",HUB,"2027-01-04","TS270003",18.18,500,6635.00,
  "S1/2 + NE1/4 Sec 27; NW1/4 Sec 34, T144N R34W (Schoolcraft)",
  [(27,144,34,["S2","NE4"]),(34,144,34,["NW4"])],HUB_URL,
  "Appraisal carries recreational-trail notification clause."),
 ("H12",HUB,"2027-01-04","TS270004",34.73,455,6078.35,
  "Sec 9 ex SE NE; Sec 8, T144N R35W (Lake Hattie) — parcels are whole sections",
  [(9,144,35,["ALL"]),(8,144,35,["ALL"])],HUB_URL,
  "Cut is 34.73 ac inside the section parcels."),
 ("H13",HUB,"2027-01-04","TS270015",27.4,430,6149.00,
  "SW NE, part SE NE, NW NE Sec 23, T140N R33W (Nevis)",
  [(23,140,33,["SWNE","SENE","NWNE"])],HUB_URL,""),
 ("H14",HUB,"2027-01-04","TS270014",34.5,400,11736.00,
  "SW SW, NW SW Sec 29; N1/2 SE + parts SE SE Sec 30, T139N R32W (Badoura)",
  [(29,139,32,["SWSW","NWSW"]),(30,139,32,["N2SE","SESE"])],HUB_URL,""),
 ("H15",HUB,"2027-01-04","TS270009",37.04,390,4915.80,
  "NW1/4 Sec 27, T144N R33W (Guthrie)",
  [(27,144,33,["NW4"])],HUB_URL,
  "Appraisal carries recreational-trail notification clause."),
 ("H16",HUB,"2027-01-04","TS270008",11.33,165,3435.55,
  "N1/2 NW Sec 24, T143N R34W (Lake George)",
  [(24,143,34,["N2NW"])],HUB_URL,""),
 ("H17",HUB,"2027-01-04","TS270011",15.48,130,3697.20,
  "NW SE, E1/2 SE Sec 34, T145N R34W (Rockwood)",
  [(34,145,34,["NWSE","E2SE"])],HUB_URL,
  "Appraisal carries recreational-trail notification clause."),
 # DNR Bemidji Regular, Wed Jan 13 2027 (notice 4356)
 ("B01",DNRB+" Regular","2027-01-13","B016800",46.6,None,8382.85,
  "SWSE Sec 7; NENE,NWNE,SENE,SWNE Sec 18, T143N R32W, Hubbard Co.",
  [(7,143,32,["SWSE"]),(18,143,32,["NENE","NWNE","SENE","SWNE"])],
  dnr_url("20270113 Bemidji Area Regular","B01","B016800"),""),
 ("B02",DNRB+" Regular","2027-01-13","B016801",4.8,None,7950.00,
  "GL01 Sec 4, T143N R34W, Hubbard Co.",
  [(4,143,34,["GL01"])],dnr_url("20270113 Bemidji Area Regular","B02","B016801"),""),
 ("B03",DNRB+" Regular","2027-01-13","B016802",28.1,None,14176.56,
  "NWSE Sec 31, T143N R39W, Mahnomen Co.",
  [(31,143,39,["NWSE"])],dnr_url("20270113 Bemidji Area Regular","B03","B016802"),""),
 ("B04",DNRB+" Regular","2027-01-13","B016803",22.0,None,7694.50,
  "NESE,NWSE,SESE,SWSE Sec 9, T143N R39W, Mahnomen Co.",
  [(9,143,39,["SE4"])],dnr_url("20270113 Bemidji Area Regular","B04","B016803"),""),
 ("B05",DNRB+" Regular","2027-01-13","B016804",56.1,None,11934.37,
  "NWSE,SWSE Sec 35, T143N R40W, Mahnomen Co.",
  [(35,143,40,["NWSE","SWSE"])],dnr_url("20270113 Bemidji Area Regular","B05","B016804"),""),
 ("B06",DNRB+" Regular","2027-01-13","B016805",13.3,None,2034.41,
  "GL03 Sec 18, T145N R36W, Clearwater Co.",
  [(18,145,36,["GL03"])],dnr_url("20270113 Bemidji Area Regular","B06","B016805"),""),
 ("B07",DNRB+" Regular","2027-01-13","B016806",50.6,None,35687.40,
  "GL07 Sec 13, T147N R30W, Beltrami Co.; NWSW,SENW,SWNW Sec 17 + NESE,NESW,NWSE,SWNE Sec 18, T147N R29W, Itasca Co.",
  [(13,147,30,["GL07"]),(17,147,29,["NWSW","SENW","SWNW"]),
   (18,147,29,["NESE","NESW","NWSE","SWNE"])],
  dnr_url("20270113 Bemidji Area Regular","B07","B016806"),"Two cutting blocks."),
 ("B08",DNRB+" Regular","2027-01-13","B016807",71.3,None,45248.51,
  "NENW,NESW,NWNE,NWSE,NWSW,SENW,SESW,SWSE,SWSW Sec 36, T148N R30W, Beltrami Co.",
  [(36,148,30,["NENW","NESW","NWNE","NWSE","NWSW","SENW","SESW","SWSE","SWSW"])],
  dnr_url("20270113 Bemidji Area Regular","B08","B016807"),""),
 ("B09",DNRB+" Regular","2027-01-13","B016808",47.0,None,33319.28,
  "NWSW,SESW,SWNW,SWSW Sec 36, T149N R33W, Beltrami Co.",
  [(36,149,33,["NWSW","SESW","SWNW","SWSW"])],
  dnr_url("20270113 Bemidji Area Regular","B09","B016808"),""),
 ("B10",DNRB+" Regular","2027-01-13","B016809",49.6,None,32749.40,
  "SWSE Sec 13; NENE,NESE,NWNE,SENE,SWNE Sec 24, T152N R30W, Beltrami Co.",
  [(13,152,30,["SWSE"]),(24,152,30,["NENE","NESE","NWNE","SENE","SWNE"])],
  dnr_url("20270113 Bemidji Area Regular","B10","B016809"),""),
 ("B11",DNRB+" Regular","2027-01-13","B016810",22.7,None,7362.70,
  "NENW,NWNW,NWSW,SWNW Sec 12, T152N R30W, Beltrami Co.",
  [(12,152,30,["NENW","NWNW","NWSW","SWNW"])],
  dnr_url("20270113 Bemidji Area Regular","B11","B016810"),""),
 ("B12",DNRB+" Regular","2027-01-13","B016811",69.4,None,6754.44,
  "NESW,NWSW,SESW,SWSW Sec 3, T154N R30W, Beltrami Co.",
  [(3,154,30,["SW4"])],dnr_url("20270113 Bemidji Area Regular","B12","B016811"),""),
 # DNR Bemidji Intermediate, Wed Jan 13 2027 (notice 4357)
 ("X01",DNRB+" Intermediate","2027-01-13","X020552",33.6,None,17365.66,
  "NESW,NWSW,SESW,SWSW Sec 16; NESW,SENW Sec 21, T143N R33W, Hubbard Co.",
  [(16,143,33,["SW4"]),(21,143,33,["NESW","SENW"])],
  dnr_url("20270113 Bemidji Area Intermediate","X01","X020552"),""),
 ("X02",DNRB+" Intermediate","2027-01-13","X020553",55.1,None,21001.68,
  "NESW,SENW,SESW,SWSW Sec 28, T143N R39W, Mahnomen Co.",
  [(28,143,39,["NESW","SENW","SESW","SWSW"])],
  dnr_url("20270113 Bemidji Area Intermediate","X02","X020553"),""),
 ("X03",DNRB+" Intermediate","2027-01-13","X020554",111.4,None,10351.17,
  "NENE,NENW,NESW,NWNE,NWNW,NWSW,SENW,SWNE,SWNW Sec 23, T144N R28W, Cass Co.",
  [(23,144,28,["NENE","NENW","NESW","NWNE","NWNW","NWSW","SENW","SWNE","SWNW"])],
  dnr_url("20270113 Bemidji Area Intermediate","X03","X020554"),""),
 ("X04",DNRB+" Intermediate","2027-01-13","X020555",2.4,None,1592.00,
  "SWNW Sec 28, T145N R28W, Cass Co.",
  [(28,145,28,["SWNW"])],dnr_url("20270113 Bemidji Area Intermediate","X04","X020555"),""),
 ("X05",DNRB+" Intermediate","2027-01-13","X020556",38.1,None,11744.66,
  "NESE,SESE,SWSE Sec 34, T145N R33W, Hubbard Co.",
  [(34,145,33,["NESE","SESE","SWSE"])],
  dnr_url("20270113 Bemidji Area Intermediate","X05","X020556"),""),
 ("X06",DNRB+" Intermediate","2027-01-13","X020557",18.6,None,2019.05,
  "NESW,SESW,SWSE Sec 1, T145N R39W, Mahnomen Co.",
  [(1,145,39,["NESW","SESW","SWSE"])],
  dnr_url("20270113 Bemidji Area Intermediate","X06","X020557"),""),
 ("X07",DNRB+" Intermediate","2027-01-13","X020558",106.8,None,20655.57,
  "NESW,NWSE,SENW,SESW,SWNE,SWSE Sec 12; NENW Sec 13, T145N R39W, Mahnomen Co.",
  [(12,145,39,["NESW","NWSE","SENW","SESW","SWNE","SWSE"]),(13,145,39,["NENW"])],
  dnr_url("20270113 Bemidji Area Intermediate","X07","X020558"),"Two cutting blocks."),
 ("X08",DNRB+" Intermediate","2027-01-13","X020559",17.2,None,1560.00,
  "GL08,NESW,SESW Sec 30, T146N R34W, Beltrami Co.",
  [(30,146,34,["GL08","NESW","SESW"])],
  dnr_url("20270113 Bemidji Area Intermediate","X08","X020559"),""),
 ("X09",DNRB+" Intermediate","2027-01-13","X020560",71.8,None,22964.36,
  "GL02,GL03,GL04,NENE,NWNW,SENE,SENW,SWNW Sec 16, T147N R30W, Beltrami Co.",
  [(16,147,30,["GL02","GL03","GL04","NENE","NWNW","SENE","SENW","SWNW"])],
  dnr_url("20270113 Bemidji Area Intermediate","X09","X020560"),""),
 ("X10",DNRB+" Intermediate","2027-01-13","X020561",36.8,None,40252.50,
  "GL01,GL03,GL07,NENW,SENW,SWNW Sec 16, T149N R32W, Beltrami Co.",
  [(16,149,32,["GL01","GL03","GL07","NENW","SENW","SWNW"])],
  dnr_url("20270113 Bemidji Area Intermediate","X10","X020561"),""),
 ("X11",DNRB+" Intermediate","2027-01-13","X020562",16.5,None,15050.86,
  "SESE Sec 19; SWSW Sec 20; NWNW Sec 29; NENE Sec 30, T152N R30W, Beltrami Co.",
  [(19,152,30,["SESE"]),(20,152,30,["SWSW"]),(29,152,30,["NWNW"]),(30,152,30,["NENE"])],
  dnr_url("20270113 Bemidji Area Intermediate","X11","X020562"),""),
 ("X12",DNRB+" Intermediate","2027-01-13","X020563",20.5,None,10896.80,
  "NENE,NESE,SENE Sec 24, T152N R30W, Beltrami Co.",
  [(24,152,30,["NENE","NESE","SENE"])],
  dnr_url("20270113 Bemidji Area Intermediate","X12","X020563"),""),
 ("X13",DNRB+" Intermediate","2027-01-13","X020564",43.1,None,11571.11,
  "NENW,NESW,NWNE,SENW,SWNE Sec 9, T153N R30W, Beltrami Co.",
  [(9,153,30,["NENW","NESW","NWNE","SENW","SWNE"])],
  dnr_url("20270113 Bemidji Area Intermediate","X13","X020564"),""),
 # DNR Jan 20-21 2027 sealed-bid notices 4409/4410/4352/4353 (added Dec 21, 2026 watch)
 ('4352-B01','MN DNR — Northwest Regional Regular','2027-01-21','B016813',17.0,None,25047.83,
  'GL06,GL07 Sec 36, T138N R32W, Cass Co.',
  [(36, 138, 32, ['GL06', 'GL07'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Regular','B01','B016813'),''),
 ('4352-B02','MN DNR — Northwest Regional Regular','2027-01-21','B016814',83.2,None,40616.56,
  'GL02,NESE,NWSE,SENE,SWNE Sec 7, T139N R25W, Cass Co.; NESW,NWSW,SENW,SWNE,SWNW,SWSW Sec 8, T139N R25W, Cass Co.',
  [(7, 139, 25, ['GL02', 'NESE', 'NWSE', 'SENE', 'SWNE']), (8, 139, 25, ['NESW', 'NWSW', 'SENW', 'SWNE', 'SWNW', 'SWSW'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Regular','B02','B016814'),''),
 ('4352-B03','MN DNR — Northwest Regional Regular','2027-01-21','B016815',49.5,None,67043.1,
  'GL02,NENE,NWNE,SENE,SWNE Sec 36, T141N R36W, Becker Co.',
  [(36, 141, 36, ['GL02', 'NENE', 'NWNE', 'SENE', 'SWNE'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Regular','B03','B016815'),''),
 ('4352-B04','MN DNR — Northwest Regional Regular','2027-01-21','B016816',48.1,None,26513.9,
  'NESE,SESE Sec 9, T142N R32W, Hubbard Co.; NWSW,SWSW Sec 10, T142N R32W, Hubbard Co.; NENE Sec 16, T142N R32W, Hubbard Co.',
  [(9, 142, 32, ['NESE', 'SESE']), (10, 142, 32, ['NWSW', 'SWSW']), (16, 142, 32, ['NENE'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Regular','B04','B016816'),''),
 ('4352-B05','MN DNR — Northwest Regional Regular','2027-01-21','B016817',58.4,None,34012.15,
  'NWSE,SWNE Sec 7, T144N R29W, Cass Co.; NESE,SESE,SWSE Sec 12, T144N R30W, Cass Co.',
  [(7, 144, 29, ['NWSE', 'SWNE']), (12, 144, 30, ['NESE', 'SESE', 'SWSE'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Regular','B05','B016817'),''),
 ('4352-B06','MN DNR — Northwest Regional Regular','2027-01-21','B016818',47.6,None,28276.35,
  'GL03,NESW,NWSW,SWNW Sec 21, T147N R29W, Itasca Co.',
  [(21, 147, 29, ['GL03', 'NESW', 'NWSW', 'SWNW'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Regular','B06','B016818'),''),
 ('4352-B07','MN DNR — Northwest Regional Regular','2027-01-21','B016819',76.8,None,53267.2,
  'NESE,NESW,NWSE,NWSW,SESE,SESW,SWSE,SWSW Sec 25, T159N R28W, Koochiching Co.',
  [(25, 159, 28, ['NESE', 'NESW', 'NWSE', 'NWSW', 'SESE', 'SESW', 'SWSE', 'SWSW'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Regular','B07','B016819'),''),
 ('4352-B08','MN DNR — Northwest Regional Regular','2027-01-21','B016820',23.3,None,7056.7,
  'SESE,SWSE Sec 1, T161N R35W, Roseau Co.; NENE,NESE,SENE Sec 12, T161N R35W, Roseau Co.',
  [(1, 161, 35, ['SESE', 'SWSE']), (12, 161, 35, ['NENE', 'NESE', 'SENE'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Regular','B08','B016820'),''),
 ('4352-B09','MN DNR — Northwest Regional Regular','2027-01-21','B016821',22.4,None,3024.78,
  'SESE Sec 34, T161N R36W, Roseau Co.; SWSW Sec 35, T161N R36W, Roseau Co.',
  [(34, 161, 36, ['SESE']), (35, 161, 36, ['SWSW'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Regular','B09','B016821'),''),
 ('4353-X01','MN DNR — Northwest Regional Intermediate','2027-01-21','X020568',50.0,None,26080.7,
  'GL03,GL99,NESE Sec 11, T139N R26W, Cass Co.; GL04,NWSW Sec 12, T139N R26W, Cass Co.',
  [(11, 139, 26, ['GL03', 'GL99', 'NESE']), (12, 139, 26, ['GL04', 'NWSW'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Intermediate','X01','X020568'),''),
 ('4353-X02','MN DNR — Northwest Regional Intermediate','2027-01-21','X020569',55.4,None,34919.9,
  'NESW,NWNE,NWSE,SENE,SESW,SWNE,SWSE Sec 34, T139N R31W, Cass Co.',
  [(34, 139, 31, ['NESW', 'NWNE', 'NWSE', 'SENE', 'SESW', 'SWNE', 'SWSE'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Intermediate','X02','X020569'),''),
 ('4353-X03','MN DNR — Northwest Regional Intermediate','2027-01-21','X020570',16.7,None,6405.26,
  'NESW,SESW Sec 20, T139N R39W, Becker Co.',
  [(20, 139, 39, ['NESW', 'SESW'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Intermediate','X03','X020570'),'Appraisal names the North Country Trail: 25-ft no-slash/soil-disturbance buffer, designated crossings only, orange-painted reserve trees.'),
 ('4353-X04','MN DNR — Northwest Regional Intermediate','2027-01-21','X020571',56.9,None,39514.0,
  'SESW,SWSE Sec 16, T140N R37W, Becker Co.; NENW,NESW,NWNE,NWNW,NWSW,SENW,SWNW Sec 21, T140N R37W, Becker Co.',
  [(16, 140, 37, ['SESW', 'SWSE']), (21, 140, 37, ['NENW', 'NESW', 'NWNE', 'NWNW', 'NWSW', 'SENW', 'SWNW'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Intermediate','X04','X020571'),''),
 ('4353-X05','MN DNR — Northwest Regional Intermediate','2027-01-21','X020572',64.7,None,45918.08,
  'NESW,NWSW,SENW,SWNW Sec 16, T143N R28W, Cass Co.; NESE,NWSE,SENE,SENW,SWNE Sec 17, T143N R28W, Cass Co.',
  [(16, 143, 28, ['NESW', 'NWSW', 'SENW', 'SWNW']), (17, 143, 28, ['NESE', 'NWSE', 'SENE', 'SENW', 'SWNE'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Intermediate','X05','X020572'),''),
 ('4353-X06','MN DNR — Northwest Regional Intermediate','2027-01-21','X020573',70.5,None,27980.6,
  'NENW,NESW,NWNE,NWSW,SENW,SWNE,SWNW,SWSW Sec 23, T144N R28W, Cass Co.',
  [(23, 144, 28, ['NENW', 'NESW', 'NWNE', 'NWSW', 'SENW', 'SWNE', 'SWNW', 'SWSW'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Intermediate','X06','X020573'),''),
 ('4353-X07','MN DNR — Northwest Regional Intermediate','2027-01-21','X020574',10.2,None,505.84,
  'NESW,NWNW,SENW,SWNW Sec 11, T144N R38W, Clearwater Co.',
  [(11, 144, 38, ['NESW', 'NWNW', 'SENW', 'SWNW'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Intermediate','X07','X020574'),''),
 ('4353-X08','MN DNR — Northwest Regional Intermediate','2027-01-21','X020575',7.6,None,2927.21,
  'SWSW Sec 12, T145N R29W, Cass Co.',
  [(12, 145, 29, ['SWSW'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Intermediate','X08','X020575'),''),
 ('4353-X09','MN DNR — Northwest Regional Intermediate','2027-01-21','X020576',9.7,None,1888.64,
  'SWSW Sec 22, T145N R35W, Hubbard Co.',
  [(22, 145, 35, ['SWSW'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Intermediate','X09','X020576'),''),
 ('4353-X10','MN DNR — Northwest Regional Intermediate','2027-01-21','X020577',12.6,None,4677.04,
  'GL02,GL03,NWSW Sec 24, T145N R39W, Mahnomen Co.',
  [(24, 145, 39, ['GL02', 'GL03', 'NWSW'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Intermediate','X10','X020577'),''),
 ('4353-X11','MN DNR — Northwest Regional Intermediate','2027-01-21','X020578',23.7,None,3719.1,
  'NESE,SENE,SESE Sec 4, T157N R27W, Koochiching Co.',
  [(4, 157, 27, ['NESE', 'SENE', 'SESE'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Intermediate','X11','X020578'),''),
 ('4353-X12','MN DNR — Northwest Regional Intermediate','2027-01-21','X020579',4.7,None,3382.27,
  'SWSE Sec 12, T159N R34W, Lake of the Woods Co.',
  [(12, 159, 34, ['SWSE'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Intermediate','X12','X020579'),''),
 ('4353-X13','MN DNR — Northwest Regional Intermediate','2027-01-21','X020580',8.3,None,2900.4,
  'NENW Sec 25, T159N R37W, Roseau Co.',
  [(25, 159, 37, ['NENW'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Intermediate','X13','X020580'),''),
 ('4353-X14','MN DNR — Northwest Regional Intermediate','2027-01-21','X020581',51.5,None,7079.4,
  'NWNE,NWSE,SWNE Sec 24, T160N R32W, Lake of the Woods Co.',
  [(24, 160, 32, ['NWNE', 'NWSE', 'SWNE'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Intermediate','X14','X020581'),''),
 ('4353-X15','MN DNR — Northwest Regional Intermediate','2027-01-21','X020582',25.6,None,3191.05,
  'NESE,NWSE Sec 5, T160N R32W, Lake of the Woods Co.',
  [(5, 160, 32, ['NESE', 'NWSE'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Intermediate','X15','X020582'),''),
 ('4353-X16','MN DNR — Northwest Regional Intermediate','2027-01-21','X020583',43.3,None,6682.0,
  'NENE,NWNE,NWSE,SENE,SWNE Sec 26, T160N R38W, Roseau Co.',
  [(26, 160, 38, ['NENE', 'NWNE', 'NWSE', 'SENE', 'SWNE'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Intermediate','X16','X020583'),''),
 ('4353-X17','MN DNR — Northwest Regional Intermediate','2027-01-21','X020584',48.3,None,9583.0,
  'NENE,NENW,NWNE,SENE,SENW,SWNE Sec 31, T161N R34W, Lake of the Woods Co.; NWNW Sec 32, T161N R34W, Lake of the Woods Co.',
  [(31, 161, 34, ['NENE', 'NENW', 'NWNE', 'SENE', 'SENW', 'SWNE']), (32, 161, 34, ['NWNW'])],
  dnr_url('20270121 Northwest Regional Sealed Bid Intermediate','X17','X020584'),''),
 ('4409-B01','MN DNR — Central Region Regular','2027-01-20','B016822',106.8,None,16088.95,
  'SWNW Sec 13, T107N R8W, Winona Co.; NESE,NWSE,SENE,SWNE Sec 14, T107N R8W, Winona Co.; NESE,NWSE,SENE,SESE,SWSE Sec 23, T107N R8W, Winona Co.; NENW,NWNW,SWNW Sec 24, T107N R8W, Winona Co.',
  [(13, 107, 8, ['SWNW']), (14, 107, 8, ['NESE', 'NWSE', 'SENE', 'SWNE']), (23, 107, 8, ['NESE', 'NWSE', 'SENE', 'SESE', 'SWSE']), (24, 107, 8, ['NENW', 'NWNW', 'SWNW'])],
  dnr_url('20270120 Central Region Regular Sealed Bid','B01','B016822'),''),
 ('4410-X01','MN DNR — Central Region Intermediate','2027-01-20','X020585',35.4,None,2241.0,
  'NESE,SESE,SWSE Sec 30, T45N R19W, Pine Co.; NENE Sec 31, T45N R19W, Pine Co.; NWNE Sec 2, T44N R20W, Pine Co.; NENE Sec 25, T45N R20W, Pine Co.; SESE,SWSE Sec 35, T45N R20W, Pine Co.',
  [(30, 45, 19, ['NESE', 'SESE', 'SWSE']), (31, 45, 19, ['NENE']), (2, 44, 20, ['NWNE']), (25, 45, 20, ['NENE']), (35, 45, 20, ['SESE', 'SWSE'])],
  dnr_url('20270120 Central Region Intermediate Sealed Bid','X01','X020585'),''),
 ('4410-X02','MN DNR — Central Region Intermediate','2027-01-20','X020586',23.6,None,1320.0,
  'SWSW Sec 16, T45N R17W, Pine Co.; NWNW Sec 21, T45N R17W, Pine Co.',
  [(16, 45, 17, ['SWSW']), (21, 45, 17, ['NWNW'])],
  dnr_url('20270120 Central Region Intermediate Sealed Bid','X02','X020586'),''),
]

QQ = ["NENE","NWNE","SENE","SWNE","NENW","NWNW","SENW","SWNW",
      "NESE","NWSE","SESE","SWSE","NESW","NWSW","SESW","SWSW"]
def expand(part):
    if part == "ALL": return QQ[:]
    if part.startswith("GL"): return [part]
    if part.endswith("4"):  # quarter: NE4 etc
        q = part[:2]; return [c for c in QQ if c[2:] == q]
    if len(part) == 4 and part[1] == "2":  # half of quarter S2SW
        half, q = part[0], part[2:]
        return [c for c in QQ if c[2:] == q and
                ((half in "NS" and c[0] == half) or (half in "EW" and c[1] == half))]
    if len(part) == 4: return [part]
    if part[1] == "2" and len(part) == 2:  # half section W2
        half = part[0]
        return [c for c in QQ if (half in "NS" and c[0] == half) or
                (half in "EW" and c[1] == half)]
    raise ValueError(part)

def fetch_township(twp, rng):
    where = (f"STATEABBR='MN' AND TWNSHPNO='{twp}' AND TWNSHPDIR='N' "
             f"AND RANGENO='{rng:03d}' AND RANGEDIR='W'")
    q = {"where": where, "outFields": "FRSTDIVNO,QQSEC,GOVLOT,SECDIVNO,SECDIVTYP,GISACRE",
         "returnGeometry": "true", "outSR": "4326", "f": "geojson",
         "resultRecordCount": "2000"}
    req = urllib.request.Request(BLM + "?" + urllib.parse.urlencode(q),
                                 headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.load(r)["features"]

def main():
    townships = sorted({(t, r) for tr in TRACTS for (_, t, r, _) in tr[8]})
    aliquots = {}  # (twp,rng,sec,code) -> geometry
    for twp, rng in townships:
        feats = fetch_township(twp, rng)
        print(f"T{twp}N R{rng}W: {len(feats)} aliquots")
        for f in feats:
            p = f["properties"]
            sec = int(p["FRSTDIVNO"])
            code = p.get("QQSEC") or (p.get("SECDIVNO") if p.get("SECDIVTYP") == "A" else None)
            if code:
                aliquots[(twp, rng, sec, code)] = f["geometry"]
            lot = p.get("GOVLOT") or (p.get("SECDIVNO") if p.get("SECDIVTYP") == "L" else None)
            if lot:
                aliquots[(twp, rng, sec, "GL" + str(lot).zfill(2))] = f["geometry"]

    # trail segments (chapter-tagged), local planar approx
    trail = json.load(open(os.path.join(ROOT, "site/data/trail-minnesota.geojson")))
    segs = []  # (chapter, [(x,y)...]) in miles-ish planar coords
    kx = 69.17 * math.cos(math.radians(47.3)); ky = 69.0
    def xy(c): return (c[0] * kx, c[1] * ky)
    for f in trail["features"]:
        g = f["geometry"]
        lines = g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]
        for line in lines:
            segs.append((f["properties"].get("chapter"), [xy(c) for c in line]))

    def polys_of(geom):
        if geom["type"] == "Polygon": return [geom["coordinates"]]
        if geom["type"] == "MultiPolygon": return geom["coordinates"]
        return []
    def in_ring(pt, ring):
        x, y = pt; inside = False
        for i in range(len(ring) - 1):
            x1, y1 = ring[i]; x2, y2 = ring[i + 1]
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                inside = not inside
        return inside
    def pt_seg(p, a, b):
        ax, ay = a; bx, by = b; px, py = p
        dx, dy = bx - ax, by - ay
        t = 0 if dx == dy == 0 else max(0, min(1, ((px-ax)*dx + (py-ay)*dy) / (dx*dx + dy*dy)))
        return math.hypot(px - (ax + t*dx), py - (ay + t*dy))
    def seg_seg(a, b, c, d):
        def orient(p, q, r):
            v = (q[0]-p[0])*(r[1]-p[1]) - (q[1]-p[1])*(r[0]-p[0])
            return 0 if abs(v) < 1e-12 else (1 if v > 0 else -1)
        if orient(a,b,c) != orient(a,b,d) and orient(c,d,a) != orient(c,d,b):
            return 0.0
        return min(pt_seg(a,c,d), pt_seg(b,c,d), pt_seg(c,a,b), pt_seg(d,a,b))

    out = []
    for (tid, seller, auction, appr, acres, cords, value, legal, units, url, note) in TRACTS:
        polys, missing = [], []
        for sec, twp, rng, parts in units:
            for part in parts:
                for code in expand(part):
                    geom = aliquots.get((twp, rng, sec, code))
                    if geom is None:
                        missing.append(f"{code} Sec{sec} T{twp} R{rng}")
                    else:
                        polys.extend(polys_of(geom))
        if not polys:
            print(tid, "UNMAPPED", missing); continue
        # trail relationship
        rings = [[xy(c) for c in ring] for poly in polys for ring in poly]
        xs = [c[0] for poly in polys for ring in poly for c in ring]
        ys = [c[1] for poly in polys for ring in poly for c in ring]
        bbox = (min(xs)*kx-2, min(ys)*ky-2, max(xs)*kx+2, max(ys)*ky+2)
        best, best_ch, crosses = 1e9, None, False
        for ch, line in segs:
            if max(p[0] for p in line) < bbox[0] or min(p[0] for p in line) > bbox[2] or \
               max(p[1] for p in line) < bbox[1] or min(p[1] for p in line) > bbox[3]:
                # still need distance if nothing closer; cheap centroid bound
                cx = sum(p[0] for p in line)/len(line); cy = sum(p[1] for p in line)/len(line)
                if math.hypot(cx-(bbox[0]+bbox[2])/2, cy-(bbox[1]+bbox[3])/2) > best + 30:
                    continue
            for i in range(len(line) - 1):
                a, b = line[i], line[i+1]
                for ring in rings:
                    if in_ring(a, ring) or in_ring(b, ring):
                        crosses = True; d = 0.0
                    else:
                        d = min(seg_seg(a, b, ring[j], ring[j+1])
                                for j in range(len(ring)-1))
                    if d < best:
                        best, best_ch = d, ch
                    if best == 0:
                        break
                if best == 0 and crosses:
                    break
        rel = ("crosses trail" if crosses else
               "within 0.25 mi of trail" if best <= 0.25 else
               "within 1 mi of trail" if best <= 1 else
               f"{best:.1f} mi from trail")
        props = {
            "tract": tid, "seller": seller, "auction_date": auction,
            "appraisal": appr, "sale_acres": acres, "cords": cords,
            "appraised_value": value, "legal": legal,
            "trail_distance_mi": round(best, 2), "crosses_trail": crosses,
            "trail_chapter": best_ch, "trail_relation": rel,
            "source_url": url, "note": note,
            "unmapped_parts": missing,
            "geometry_basis": "PLSS legal-description unit (BLM cadNSDI aliquot parts); cutting boundary is smaller",
        }
        out.append({"type": "Feature", "properties": props,
                    "geometry": {"type": "MultiPolygon", "coordinates": polys}})
        print(tid, rel, best_ch, "missing:", missing)
    fc = {"type": "FeatureCollection", "features": out}
    dest = os.path.join(ROOT, "site/data/timber-january-2027.geojson")
    with open(dest, "w") as fh:
        json.dump(fc, fh)
    print(len(out), "tracts ->", dest, os.path.getsize(dest), "bytes")

if __name__ == "__main__":
    main()

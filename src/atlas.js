// Mechanical inputs only. North to south rows, left to right, zero-based.
// M P O F W = Colony resources, G hub, D barren, ? concealed, . Open.
// * main supply, no printed value. Locations rc plus clockwise side
// from NE or corner from N. A trailing resource fixes a port, A means 3:1.
export const atlas={
B4:["M12 G5 . . / . . . O4 W9 / . F4 O6 . F3 . / O2 W5 P10 . G4 / M8 O10 O9 P8 . . / F11 W3 M11 . W8 / F6 P5 . M10",
"214F 221A 405W 430O 403A 604M 613P 611A","00","frame"],
B5:["W8 O11 . G4 . / . . . . M5 W2 / . O5 P6 W4 . P9 . / F12 M11 F3 O9 . G10 / M6 P10 D F11 P5 . . / W3 O4 M9 O8 . M3 / F8 P2 W10 . F6",
"214A 235W 330A 405O 403M 442F 604A 613P 621A","42","frame"],
E4:["G9 . * * * . W6 / W11 . * * * * . . / O8 . * * * * * . M12 / . * * * * * * . / M4 . * * * * * . F3 / P2 . * * * * . . / G5 . * * * . G10",
"125 030 150 224 261 313 362 523 633 642 551","D","frame"],
B6:[". . F4 O3 / W4 P9 . F9 M5 / O6 W10 . P8 M11 . / . . . . . / F11 W8 P3 . M10 M6 / P5 O9 . W2 F5 / O12 . . .",
"140A 205A 112W 243M 400P 403A 512O 535A 452F","60","frame"],
B7:["O8 . P9 P11 / M10 . W3 F12 O5 / F5 P3 . M5 W10 . / . . P6 . . / M4 O9 . . P9 O11 / F6 W4 M2 . W8 / O10 F11 . F4",
"104F 202A 142P 325A 403M 510A 604O 455W 452A","13","frame"],
E5:["O12 W4 . P6 . W9 O6 / P8 W10 . W11 M10 . F3 M10 / M11 F9 . O3 P4 . . P4 . / . . . . . . . . / . M4 . . O8 P10 . P5 F6 / P9 F12 . F5 W3 . M8 O9 / O5 W6 . O2 . M5 F2",
"015 030 060 112 163 213 504 610 533 571 653","00","frame"],
B8:["? ? . M6 P11 / ? ? ? . P5 F3 / . . . ? . O8 O9 / P6 O5 . ? . W4 / . M11 P9 . ? . . / . W8 F10 . ? ? / . O12 . ? ?",
"030A 041O 260F 351A 303W 413P 522M 614A","61","frame"],
B9:["? . M4 F10 W3 / ? ? . O9 P6 M12 / . . ? . . O10 W8 / W3 . ? ? . F11 / F6 P4 . ? ? . P5 / M9 O8 . ? ? . / O2 P5 . ? ?",
"020O 045F 041A 260M 460A 304P 403W 604A 602A","15","frame"],
E6:["P10 . ? ? . P9 F2 / O6 . ? ? ? . F5 W12 / F12 M4 . ? ? ? . O4 M8 / W11 O5 . ? ? . P6 O3 / F6 P3 . ? ? ? . W9 F4 / M9 O8 . ? ? ? . M10 / M11 W10 . ? ? . P8",
"105A 050P 280A 211O 163O 304W 480M 482F 504A 610A 574A","20","frame"],
B10:["G4 D . W8 / P3 D P4 . O12 / F6 D M5 O6 . . / . W3 P10 . G5 / P11 M6 F2 M9 . . / W10 F9 P8 . F9 / O8 O4 . W5",
"120P 430A 432A 415F 403O 602M 604W 611A","11","frame"],
B11:["G10 D P5 . W9 / W11 D M3 O6 . F4 / F8 D W8 F10 P4 . M2 / . P10 M11 O9 . . / M12 M6 F5 P8 . G5 O3 / O3 O11 W4 . . . / . P9 . W6 F12",
"021M 240A 242A 314O 432A 504F 502W 613A 611P","11","frame"],
E7:["G4 W6 M11 . P12 F5 W3 M6 / P5 O2 D D D D D . . / . . . F2 P8 O9 P10 . . G10 / W4 P5 F10 M5 O10 P4 M8 . . / O12 F3 M12 W6 M11 W3 F9 . . W8 / M9 W11 . . . . . O11 P3 / O6 . O8 F2 . G4 . F9",
"305 325 261 405 362 422 443 463 504 512 603","D","66"],
B12:["G W . D W F / . . . . . . . / F6 P9 W11 M5 P6 W4 . O / O10 M8 O4 F12 P5 O2 . / P11 F9 W3 O8 M10 F3 . P / . . . . . . . / D M . M D G",
"005 035 603 632 270 472","64","02"],
E8:["D D . G G . O O / . . . . . . . . . / F3 M5 W11 O8 M4 P10 F4 M3 P8 W5 / P11 O12 P5 F10 O5 M9 F2 O9 M10 / P6 W4 F9 M8 P11 W3 O4 F6 P3 W6 / . . . . . . . . . / D D . W M . F G",
"010F 035A 060P 070A 603M 612O 642W 663A","D","62"],
B14:["P4 O6 M5 O11 F8 / F3 P12 . . P3 W9 / F12 . . G . . . / . D . . D . / . . . G . . W2 / M9 F2 . . O11 W4 / O10 P6 W5 F10 M8",
"000 035 104 151 461 504 552 613 632","20","frame"],
E9:["P4 O6 M5 F12 M3 O11 F8 / F3 P12 . . . . P3 W9 / F11 . . D . D . . O3 / . G . . . . G . / W8 . . D . D . . W2 / M9 F2 . . . . O11 W4 / O10 P6 W5 P11 P8 F10 M6",
"000 035 055 104 171 481 504 572 613 622 652","20","frame"],
B17:["G11 W6 . . F4 M5 / M . . D . W9 P10 / F4 . . D . P3 O8 P5 / . W8 . . F6 M9 O12 / F10 . . D . O11 P8 O9 / M . . O . W5 P2 / G3 W6 . . F10 M4",
"045 055 051 161 361 472 562 642",null,"63"],
E10:["G3 . W6 . . O5 F4 M9 / . . . . D . W3 M10 P11 / G11 D W8 . . . P12 P6 O4 P10 / . . . D . F6 F4 W5 O8 / G11 D W6 . . . O2 O10 M3 O5 / . . . . D . F11 W9 M8 / G3 . W8 . . P9 F5 P4",
"065 075 071 181 381 581 671 673 663",null,"63"],
B19:["G8 M2 . W10 . . / . . . P11 . D . / W12 F6 M11 F10 O3 P9 D . / W3 F4 W6 O5 M4 D . / M8 O9 . . M10 . . G6 / . P3 . P8 F9 . P4 / W5 . O11 O2 . F5",
"215 235 240 304 312 542 622 540 514","26",null],
E11:["G8 . O10 . F12 . . . / . . M11 . P11 . . D D / . M2 O5 F6 M5 F3 O8 P11 D . / . F9 W3 P4 W6 F10 O9 M10 D / . . M8 O5 . M4 P8 W12 . . / G6 . P10 W3 . W9 F4 . P4 / . W5 P9 . O2 O11 . G6",
"214 225 230 250 332 424 524 472 562 612 642","28",null],
B20:[5,"","frame","frame"],E12:[8,"","frame","frame"]
};
for(const row of Object.values(atlas))Object.freeze(row);
Object.freeze(atlas);

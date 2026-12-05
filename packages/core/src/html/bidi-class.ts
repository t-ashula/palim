// Unicode 17.0.0 DerivedBidiClass data (L, R and AL), from the Unicode
// tables bundled with the engine262 conformance checkout.
const STRONG_RANGES = `
41-5a:l 61-7a:l aa-aa:l b5-b5:l ba-ba:l c0-d6:l
d8-f6:l f8-2b8:l 2bb-2c1:l 2d0-2d1:l 2e0-2e4:l 2ee-2ee:l
370-373:l 376-377:l 37a-37d:l 37f-37f:l 386-386:l 388-38a:l
38c-38c:l 38e-3a1:l 3a3-3f5:l 3f7-482:l 48a-52f:l 531-556:l
559-589:l 5be-5be:r 5c0-5c0:r 5c3-5c3:r 5c6-5c6:r 5d0-5ea:r
5ef-5f4:r 608-608:r 60b-60b:r 60d-60d:r 61b-64a:r 66d-66f:r
671-6d5:r 6e5-6e6:r 6ee-6ef:r 6fa-70d:r 70f-710:r 712-72f:r
74d-7a5:r 7b1-7b1:r 7c0-7ea:r 7f4-7f5:r 7fa-7fa:r 7fe-815:r
81a-81a:r 824-824:r 828-828:r 830-83e:r 840-858:r 85e-85e:r
860-86a:r 870-88f:r 8a0-8c9:r 903-939:l 93b-93b:l 93d-940:l
949-94c:l 94e-950:l 958-961:l 964-980:l 982-983:l 985-98c:l
98f-990:l 993-9a8:l 9aa-9b0:l 9b2-9b2:l 9b6-9b9:l 9bd-9c0:l
9c7-9c8:l 9cb-9cc:l 9ce-9ce:l 9d7-9d7:l 9dc-9dd:l 9df-9e1:l
9e6-9f1:l 9f4-9fa:l 9fc-9fd:l a03-a03:l a05-a0a:l a0f-a10:l
a13-a28:l a2a-a30:l a32-a33:l a35-a36:l a38-a39:l a3e-a40:l
a59-a5c:l a5e-a5e:l a66-a6f:l a72-a74:l a76-a76:l a83-a83:l
a85-a8d:l a8f-a91:l a93-aa8:l aaa-ab0:l ab2-ab3:l ab5-ab9:l
abd-ac0:l ac9-ac9:l acb-acc:l ad0-ad0:l ae0-ae1:l ae6-af0:l
af9-af9:l b02-b03:l b05-b0c:l b0f-b10:l b13-b28:l b2a-b30:l
b32-b33:l b35-b39:l b3d-b3e:l b40-b40:l b47-b48:l b4b-b4c:l
b57-b57:l b5c-b5d:l b5f-b61:l b66-b77:l b83-b83:l b85-b8a:l
b8e-b90:l b92-b95:l b99-b9a:l b9c-b9c:l b9e-b9f:l ba3-ba4:l
ba8-baa:l bae-bb9:l bbe-bbf:l bc1-bc2:l bc6-bc8:l bca-bcc:l
bd0-bd0:l bd7-bd7:l be6-bf2:l c01-c03:l c05-c0c:l c0e-c10:l
c12-c28:l c2a-c39:l c3d-c3d:l c41-c44:l c58-c5a:l c5c-c5d:l
c60-c61:l c66-c6f:l c77-c77:l c7f-c80:l c82-c8c:l c8e-c90:l
c92-ca8:l caa-cb3:l cb5-cb9:l cbd-cc4:l cc6-cc8:l cca-ccb:l
cd5-cd6:l cdc-cde:l ce0-ce1:l ce6-cef:l cf1-cf3:l d02-d0c:l
d0e-d10:l d12-d3a:l d3d-d40:l d46-d48:l d4a-d4c:l d4e-d4f:l
d54-d61:l d66-d7f:l d82-d83:l d85-d96:l d9a-db1:l db3-dbb:l
dbd-dbd:l dc0-dc6:l dcf-dd1:l dd8-ddf:l de6-def:l df2-df4:l
e01-e30:l e32-e33:l e40-e46:l e4f-e5b:l e81-e82:l e84-e84:l
e86-e8a:l e8c-ea3:l ea5-ea5:l ea7-eb0:l eb2-eb3:l ebd-ebd:l
ec0-ec4:l ec6-ec6:l ed0-ed9:l edc-edf:l f00-f17:l f1a-f34:l
f36-f36:l f38-f38:l f3e-f47:l f49-f6c:l f7f-f7f:l f85-f85:l
f88-f8c:l fbe-fc5:l fc7-fcc:l fce-fda:l 1000-102c:l 1031-1031:l
1038-1038:l 103b-103c:l 103f-1057:l 105a-105d:l 1061-1070:l 1075-1081:l
1083-1084:l 1087-108c:l 108e-109c:l 109e-10c5:l 10c7-10c7:l 10cd-10cd:l
10d0-1248:l 124a-124d:l 1250-1256:l 1258-1258:l 125a-125d:l 1260-1288:l
128a-128d:l 1290-12b0:l 12b2-12b5:l 12b8-12be:l 12c0-12c0:l 12c2-12c5:l
12c8-12d6:l 12d8-1310:l 1312-1315:l 1318-135a:l 1360-137c:l 1380-138f:l
13a0-13f5:l 13f8-13fd:l 1401-167f:l 1681-169a:l 16a0-16f8:l 1700-1711:l
1715-1715:l 171f-1731:l 1734-1736:l 1740-1751:l 1760-176c:l 176e-1770:l
1780-17b3:l 17b6-17b6:l 17be-17c5:l 17c7-17c8:l 17d4-17da:l 17dc-17dc:l
17e0-17e9:l 1810-1819:l 1820-1878:l 1880-1884:l 1887-18a8:l 18aa-18aa:l
18b0-18f5:l 1900-191e:l 1923-1926:l 1929-192b:l 1930-1931:l 1933-1938:l
1946-196d:l 1970-1974:l 1980-19ab:l 19b0-19c9:l 19d0-19da:l 1a00-1a16:l
1a19-1a1a:l 1a1e-1a55:l 1a57-1a57:l 1a61-1a61:l 1a63-1a64:l 1a6d-1a72:l
1a80-1a89:l 1a90-1a99:l 1aa0-1aad:l 1b04-1b33:l 1b35-1b35:l 1b3b-1b3b:l
1b3d-1b41:l 1b43-1b4c:l 1b4e-1b6a:l 1b74-1b7f:l 1b82-1ba1:l 1ba6-1ba7:l
1baa-1baa:l 1bae-1be5:l 1be7-1be7:l 1bea-1bec:l 1bee-1bee:l 1bf2-1bf3:l
1bfc-1c2b:l 1c34-1c35:l 1c3b-1c49:l 1c4d-1c8a:l 1c90-1cba:l 1cbd-1cc7:l
1cd3-1cd3:l 1ce1-1ce1:l 1ce9-1cec:l 1cee-1cf3:l 1cf5-1cf7:l 1cfa-1cfa:l
1d00-1dbf:l 1e00-1f15:l 1f18-1f1d:l 1f20-1f45:l 1f48-1f4d:l 1f50-1f57:l
1f59-1f59:l 1f5b-1f5b:l 1f5d-1f5d:l 1f5f-1f7d:l 1f80-1fb4:l 1fb6-1fbc:l
1fbe-1fbe:l 1fc2-1fc4:l 1fc6-1fcc:l 1fd0-1fd3:l 1fd6-1fdb:l 1fe0-1fec:l
1ff2-1ff4:l 1ff6-1ffc:l 200e-200e:l 200f-200f:r 2071-2071:l 207f-207f:l
2090-209c:l 2102-2102:l 2107-2107:l 210a-2113:l 2115-2115:l 2119-211d:l
2124-2124:l 2126-2126:l 2128-2128:l 212a-212d:l 212f-2139:l 213c-213f:l
2145-2149:l 214e-214f:l 2160-2188:l 2336-237a:l 2395-2395:l 249c-24e9:l
26ac-26ac:l 2800-28ff:l 2c00-2ce4:l 2ceb-2cee:l 2cf2-2cf3:l 2d00-2d25:l
2d27-2d27:l 2d2d-2d2d:l 2d30-2d67:l 2d6f-2d70:l 2d80-2d96:l 2da0-2da6:l
2da8-2dae:l 2db0-2db6:l 2db8-2dbe:l 2dc0-2dc6:l 2dc8-2dce:l 2dd0-2dd6:l
2dd8-2dde:l 3005-3007:l 3021-3029:l 302e-302f:l 3031-3035:l 3038-303c:l
3041-3096:l 309d-309f:l 30a1-30fa:l 30fc-30ff:l 3105-312f:l 3131-318e:l
3190-31bf:l 31f0-321c:l 3220-324f:l 3260-327b:l 327f-32b0:l 32c0-32cb:l
32d0-3376:l 337b-33dd:l 33e0-33fe:l 3400-4dbf:l 4e00-a48c:l a4d0-a60c:l
a610-a62b:l a640-a66e:l a680-a69d:l a6a0-a6ef:l a6f2-a6f7:l a722-a787:l
a789-a7dc:l a7f1-a801:l a803-a805:l a807-a80a:l a80c-a824:l a827-a827:l
a830-a837:l a840-a873:l a880-a8c3:l a8ce-a8d9:l a8f2-a8fe:l a900-a925:l
a92e-a946:l a952-a953:l a95f-a97c:l a983-a9b2:l a9b4-a9b5:l a9ba-a9bb:l
a9be-a9cd:l a9cf-a9d9:l a9de-a9e4:l a9e6-a9fe:l aa00-aa28:l aa2f-aa30:l
aa33-aa34:l aa40-aa42:l aa44-aa4b:l aa4d-aa4d:l aa50-aa59:l aa5c-aa7b:l
aa7d-aaaf:l aab1-aab1:l aab5-aab6:l aab9-aabd:l aac0-aac0:l aac2-aac2:l
aadb-aaeb:l aaee-aaf5:l ab01-ab06:l ab09-ab0e:l ab11-ab16:l ab20-ab26:l
ab28-ab2e:l ab30-ab69:l ab70-abe4:l abe6-abe7:l abe9-abec:l abf0-abf9:l
ac00-d7a3:l d7b0-d7c6:l d7cb-d7fb:l d800-fa6d:l fa70-fad9:l fb00-fb06:l
fb13-fb17:l fb1d-fb1d:r fb1f-fb28:r fb2a-fb36:r fb38-fb3c:r fb3e-fb3e:r
fb40-fb41:r fb43-fb44:r fb46-fb4f:r fb50-fbc2:r fbd3-fd3d:r fd50-fd8f:r
fd92-fdc7:r fdf0-fdfc:r fe70-fe74:r fe76-fefc:r ff21-ff3a:l ff41-ff5a:l
ff66-ffbe:l ffc2-ffc7:l ffca-ffcf:l ffd2-ffd7:l ffda-ffdc:l 10000-1000b:l
1000d-10026:l 10028-1003a:l 1003c-1003d:l 1003f-1004d:l 10050-1005d:l 10080-100fa:l
10100-10100:l 10102-10102:l 10107-10133:l 10137-1013f:l 1018d-1018e:l 101d0-101fc:l
10280-1029c:l 102a0-102d0:l 10300-10323:l 1032d-1034a:l 10350-10375:l 10380-1039d:l
1039f-103c3:l 103c8-103d5:l 10400-1049d:l 104a0-104a9:l 104b0-104d3:l 104d8-104fb:l
10500-10527:l 10530-10563:l 1056f-1057a:l 1057c-1058a:l 1058c-10592:l 10594-10595:l
10597-105a1:l 105a3-105b1:l 105b3-105b9:l 105bb-105bc:l 105c0-105f3:l 10600-10736:l
10740-10755:l 10760-10767:l 10780-10785:l 10787-107b0:l 107b2-107ba:l 10800-10805:r
10808-10808:r 1080a-10835:r 10837-10838:r 1083c-1083c:r 1083f-10855:r 10857-1089e:r
108a7-108af:r 108e0-108f2:r 108f4-108f5:r 108fb-1091b:r 10920-10939:r 1093f-10959:r
10980-109b7:r 109bc-109cf:r 109d2-10a00:r 10a10-10a13:r 10a15-10a17:r 10a19-10a35:r
10a40-10a48:r 10a50-10a58:r 10a60-10a9f:r 10ac0-10ae4:r 10aeb-10af6:r 10b00-10b35:r
10b40-10b55:r 10b58-10b72:r 10b78-10b91:r 10b99-10b9c:r 10ba9-10baf:r 10c00-10c48:r
10c80-10cb2:r 10cc0-10cf2:r 10cfa-10cff:r 10d00-10d23:r 10d4a-10d65:r 10d6f-10d85:r
10d8e-10d8f:r 10e80-10ea9:r 10ead-10ead:r 10eb0-10eb1:r 10ec2-10ec7:r 10f00-10f27:r
10f30-10f45:r 10f51-10f59:r 10f70-10f81:r 10f86-10f89:r 10fb0-10fcb:r 10fe0-10ff6:r
11000-11000:l 11002-11037:l 11047-1104d:l 11066-1106f:l 11071-11072:l 11075-11075:l
11082-110b2:l 110b7-110b8:l 110bb-110c1:l 110cd-110cd:l 110d0-110e8:l 110f0-110f9:l
11103-11126:l 1112c-1112c:l 11136-11147:l 11150-11172:l 11174-11176:l 11182-111b5:l
111bf-111c8:l 111cd-111ce:l 111d0-111df:l 111e1-111f4:l 11200-11211:l 11213-1122e:l
11232-11233:l 11235-11235:l 11238-1123d:l 1123f-11240:l 11280-11286:l 11288-11288:l
1128a-1128d:l 1128f-1129d:l 1129f-112a9:l 112b0-112de:l 112e0-112e2:l 112f0-112f9:l
11302-11303:l 11305-1130c:l 1130f-11310:l 11313-11328:l 1132a-11330:l 11332-11333:l
11335-11339:l 1133d-1133f:l 11341-11344:l 11347-11348:l 1134b-1134d:l 11350-11350:l
11357-11357:l 1135d-11363:l 11380-11389:l 1138b-1138b:l 1138e-1138e:l 11390-113b5:l
113b7-113ba:l 113c2-113c2:l 113c5-113c5:l 113c7-113ca:l 113cc-113cd:l 113cf-113cf:l
113d1-113d1:l 113d3-113d5:l 113d7-113d8:l 11400-11437:l 11440-11441:l 11445-11445:l
11447-1145b:l 1145d-1145d:l 1145f-11461:l 11480-114b2:l 114b9-114b9:l 114bb-114be:l
114c1-114c1:l 114c4-114c7:l 114d0-114d9:l 11580-115b1:l 115b8-115bb:l 115be-115be:l
115c1-115db:l 11600-11632:l 1163b-1163c:l 1163e-1163e:l 11641-11644:l 11650-11659:l
11680-116aa:l 116ac-116ac:l 116ae-116af:l 116b6-116b6:l 116b8-116b9:l 116c0-116c9:l
116d0-116e3:l 11700-1171a:l 1171e-1171e:l 11720-11721:l 11726-11726:l 11730-11746:l
11800-1182e:l 11838-11838:l 1183b-1183b:l 118a0-118f2:l 118ff-11906:l 11909-11909:l
1190c-11913:l 11915-11916:l 11918-11935:l 11937-11938:l 1193d-1193d:l 1193f-11942:l
11944-11946:l 11950-11959:l 119a0-119a7:l 119aa-119d3:l 119dc-119df:l 119e1-119e4:l
11a00-11a00:l 11a07-11a08:l 11a0b-11a32:l 11a39-11a3a:l 11a3f-11a46:l 11a50-11a50:l
11a57-11a58:l 11a5c-11a89:l 11a97-11a97:l 11a9a-11aa2:l 11ab0-11af8:l 11b00-11b09:l
11b61-11b61:l 11b65-11b65:l 11b67-11b67:l 11bc0-11be1:l 11bf0-11bf9:l 11c00-11c08:l
11c0a-11c2f:l 11c3e-11c45:l 11c50-11c6c:l 11c70-11c8f:l 11ca9-11ca9:l 11cb1-11cb1:l
11cb4-11cb4:l 11d00-11d06:l 11d08-11d09:l 11d0b-11d30:l 11d46-11d46:l 11d50-11d59:l
11d60-11d65:l 11d67-11d68:l 11d6a-11d8e:l 11d93-11d94:l 11d96-11d96:l 11d98-11d98:l
11da0-11da9:l 11db0-11ddb:l 11de0-11de9:l 11ee0-11ef2:l 11ef5-11ef8:l 11f02-11f10:l
11f12-11f35:l 11f3e-11f3f:l 11f41-11f41:l 11f43-11f59:l 11fb0-11fb0:l 11fc0-11fd4:l
11fff-12399:l 12400-1246e:l 12470-12474:l 12480-12543:l 12f90-12ff2:l 13000-1343f:l
13441-13446:l 13460-143fa:l 14400-14646:l 16100-1611d:l 1612a-1612c:l 16130-16139:l
16800-16a38:l 16a40-16a5e:l 16a60-16a69:l 16a6e-16abe:l 16ac0-16ac9:l 16ad0-16aed:l
16af5-16af5:l 16b00-16b2f:l 16b37-16b45:l 16b50-16b59:l 16b5b-16b61:l 16b63-16b77:l
16b7d-16b8f:l 16d40-16d79:l 16e40-16e9a:l 16ea0-16eb8:l 16ebb-16ed3:l 16f00-16f4a:l
16f50-16f87:l 16f93-16f9f:l 16fe0-16fe1:l 16fe3-16fe3:l 16ff0-16ff6:l 17000-18cd5:l
18cff-18d1e:l 18d80-18df2:l 1aff0-1aff3:l 1aff5-1affb:l 1affd-1affe:l 1b000-1b122:l
1b132-1b132:l 1b150-1b152:l 1b155-1b155:l 1b164-1b167:l 1b170-1b2fb:l 1bc00-1bc6a:l
1bc70-1bc7c:l 1bc80-1bc88:l 1bc90-1bc99:l 1bc9c-1bc9c:l 1bc9f-1bc9f:l 1ccd6-1ccef:l
1cf50-1cfc3:l 1d000-1d0f5:l 1d100-1d126:l 1d129-1d166:l 1d16a-1d172:l 1d183-1d184:l
1d18c-1d1a9:l 1d1ae-1d1e8:l 1d2c0-1d2d3:l 1d2e0-1d2f3:l 1d360-1d378:l 1d400-1d454:l
1d456-1d49c:l 1d49e-1d49f:l 1d4a2-1d4a2:l 1d4a5-1d4a6:l 1d4a9-1d4ac:l 1d4ae-1d4b9:l
1d4bb-1d4bb:l 1d4bd-1d4c3:l 1d4c5-1d505:l 1d507-1d50a:l 1d50d-1d514:l 1d516-1d51c:l
1d51e-1d539:l 1d53b-1d53e:l 1d540-1d544:l 1d546-1d546:l 1d54a-1d550:l 1d552-1d6a5:l
1d6a8-1d6c0:l 1d6c2-1d6da:l 1d6dc-1d6fa:l 1d6fc-1d714:l 1d716-1d734:l 1d736-1d74e:l
1d750-1d76e:l 1d770-1d788:l 1d78a-1d7a8:l 1d7aa-1d7c2:l 1d7c4-1d7cb:l 1d800-1d9ff:l
1da37-1da3a:l 1da6d-1da74:l 1da76-1da83:l 1da85-1da8b:l 1df00-1df1e:l 1df25-1df2a:l
1e030-1e06d:l 1e100-1e12c:l 1e137-1e13d:l 1e140-1e149:l 1e14e-1e14f:l 1e290-1e2ad:l
1e2c0-1e2eb:l 1e2f0-1e2f9:l 1e4d0-1e4eb:l 1e4f0-1e4f9:l 1e5d0-1e5ed:l 1e5f0-1e5fa:l
1e5ff-1e5ff:l 1e6c0-1e6de:l 1e6e0-1e6e2:l 1e6e4-1e6e5:l 1e6e7-1e6ed:l 1e6f0-1e6f4:l
1e6fe-1e6ff:l 1e7e0-1e7e6:l 1e7e8-1e7eb:l 1e7ed-1e7ee:l 1e7f0-1e7fe:l 1e800-1e8c4:r
1e8c7-1e8cf:r 1e900-1e943:r 1e94b-1e94b:r 1e950-1e959:r 1e95e-1e95f:r 1ec71-1ecb4:r
1ed01-1ed3d:r 1ee00-1ee03:r 1ee05-1ee1f:r 1ee21-1ee22:r 1ee24-1ee24:r 1ee27-1ee27:r
1ee29-1ee32:r 1ee34-1ee37:r 1ee39-1ee39:r 1ee3b-1ee3b:r 1ee42-1ee42:r 1ee47-1ee47:r
1ee49-1ee49:r 1ee4b-1ee4b:r 1ee4d-1ee4f:r 1ee51-1ee52:r 1ee54-1ee54:r 1ee57-1ee57:r
1ee59-1ee59:r 1ee5b-1ee5b:r 1ee5d-1ee5d:r 1ee5f-1ee5f:r 1ee61-1ee62:r 1ee64-1ee64:r
1ee67-1ee6a:r 1ee6c-1ee72:r 1ee74-1ee77:r 1ee79-1ee7c:r 1ee7e-1ee7e:r 1ee80-1ee89:r
1ee8b-1ee9b:r 1eea1-1eea3:r 1eea5-1eea9:r 1eeab-1eebb:r 1f110-1f12e:l 1f130-1f169:l
1f170-1f1ac:l 1f1e6-1f202:l 1f210-1f23b:l 1f240-1f248:l 1f250-1f251:l 20000-2a6df:l
2a700-2b81d:l 2b820-2cead:l 2ceb0-2ebe0:l 2ebf0-2ee5d:l 2f800-2fa1d:l 30000-3134a:l
31350-33479:l f0000-ffffd:l 100000-10fffd:l
`
  .trim()
  .split(/\s+/u)
  .map((entry) => {
    const [range = "", direction] = entry.split(":");
    const [first = "", last = ""] = range.split("-");
    return {
      first: Number.parseInt(first, 16),
      last: Number.parseInt(last, 16),
      direction: direction === "r" ? ("rtl" as const) : ("ltr" as const),
    };
  });

export function firstStrongDirection(text: string): "ltr" | "rtl" | null {
  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0;
    let low = 0;
    let high = STRONG_RANGES.length;
    while (low < high) {
      const index = Math.floor((low + high) / 2);
      const range = STRONG_RANGES[index];
      if (range === undefined) {
        break;
      }
      if (codePoint < range.first) {
        high = index;
      } else if (codePoint > range.last) {
        low = index + 1;
      } else {
        return range.direction;
      }
    }
  }
  return null;
}

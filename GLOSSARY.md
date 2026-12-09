# WB Media Downloader

A small web app that takes a Wildberries Article and lets the user download that Product's Photos as a ZIP and its Video as an MP4.

## Language

**Article**:
The numeric identifier of a Wildberries Product, shown to shoppers as "артикул".
_Avoid_: SKU, product ID, nm, nmId (outside the API layer)

**Product**:
A Wildberries product card, identified by an Article, with an ordered set of Photos and at most one Video.
_Avoid_: card, item, listing

**Photo**:
One image of a Product, identified by its position number starting at 1.
_Avoid_: image, picture, media

**Video**:
The single promotional clip a Product may have.
_Avoid_: clip, media, stream

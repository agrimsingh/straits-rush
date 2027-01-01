"""Landmarks read off the generated views in sources/cast (pixels of the 1024 px images)."""

FITS = {
    'office_m': dict(
        src='office2', crotch=0.76,
        meta=dict(sex='m', age='adult', years=30, group='cn', outfits=['office', 'smart'], build=0.0),
        ipd=62.0,
        # front head: pupils, mouth corners, nose base y, nose half width, chin y, face half contour (y, half width)
        hf=dict(eyes=((419, 388), (605, 387)), mouth=((441, 598), (587, 597)), nose=(527, 58), chin=735,
                contour=[(450, 204), (500, 200), (550, 192), (600, 180), (640, 158), (680, 128), (710, 92), (728, 55)]),
        # side head, facing right: eye, mouth corner, nose tip, nose base, chin bottom, ear box (x0,y0,x1,y1)
        hs=dict(eye=(722, 370), mouth=(728, 548), tip=(802, 458), nose=490, chin=662, ear=(428, 350, 530, 508), temple=(640, 270)),
        # back head: centre x, ear top and bottom y
        hb=dict(cx=512, ear=(372, 525)),
        # body: per view (centre x, eye y, belt/hem y, crotch y, ankle/hem y, sole y)
        bf=dict(cx=512, rows=(117, 455, 572, 914, 978)),
        bb=dict(cx=511, rows=(117, 442, 572, 935, 978)),
        bs=dict(cx=505, rows=(122, 445, 575, 912, 962)),
        top='cool',
    ),
}

import { z } from 'zod';
import { drivingProviderSources } from '../../../shared/skiDrivingCatalog.ts';
import { cameraInventory } from './driving-parsers.ts';
import type { DrivingCamera } from '../../../shared/skiDriving.ts';

export const scotlandDirectory = 'https://www.traffic.gov.scot/tsis/cameras';
const site = z.object({
    sid: z.string().regex(/^[1-9]\d{0,3}$/),
    title: z.string().trim().min(1), roadname: z.string().trim().min(1),
    lat: z.coerce.number().min(54.6).max(59), lng: z.coerce.number().min(-8).max(-1.7),
    images: z.string().regex(/^[1-9]\d{0,3}(?:,[1-9]\d{0,3})*$/),
});
const directory = z.object({ status: z.literal('ok'), results: z.array(z.unknown()).min(1) });

// Reviewed the lens captions on Traffic Scotland's station pages on 2026-12-23.
// The directory includes the image IDs but only a shared site title. Never use
// the order, carriageway or a place name such as "South Tower" as a bearing.
const headings = new Map<string, string>();
for (const id of [
    '33-60', '34-90', '35-74', '37-87', '38-86', '41-69', '47-88', '48-92', '56-105', '59-110',
    '61-115', '71-131', '74-138', '76-142', '77-144', '95-164', '98-170', '99-172', '100-175', '102-181',
    '142-224', '144-227', '145-229', '146-231', '152-245', '154-248', '159-256', '160-258', '162-261', '165-266',
    '172-276', '218-331', '281-453', '283-455', '284-457', '285-460', '289-465', '291-469', '292-472', '293-474',
    '295-477', '296-479', '297-481', '299-485', '301-490', '302-492', '303-494',
]) headings.set(id, 'south');
for (const id of [
    '33-73', '34-61', '35-62', '37-64', '38-65', '41-68', '47-89', '48-91', '56-104', '59-109',
    '61-114', '71-132', '74-137', '76-141', '77-143', '95-165', '98-171', '99-173', '100-174', '102-180',
    '142-223', '144-226', '145-228', '146-230', '152-244', '154-247', '159-255', '160-257', '162-260', '165-265',
    '172-277', '218-330', '281-452', '283-456', '284-458', '285-459', '289-466', '291-470', '292-471', '293-473',
    '295-478', '296-480', '297-482', '299-486', '301-489', '302-491', '303-493',
]) headings.set(id, 'north');
for (const id of [
    '36-63', '39-66', '42-70', '43-76', '44-80', '45-83', '46-84', '55-102', '58-107', '60-111',
    '66-122', '67-124', '68-126', '70-129', '72-133', '73-135', '75-139', '94-162', '96-166', '97-168',
    '101-178', '140-220', '150-241', '151-243', '156-250', '158-253', '163-262', '171-274', '173-279', '217-328',
    '280-450', '290-467', '294-476', '298-484',
]) headings.set(id, 'east');
for (const id of [
    '36-72', '39-75', '42-71', '43-77', '44-81', '45-82', '46-85', '55-103', '58-108', '60-112',
    '66-123', '67-125', '68-127', '70-130', '72-134', '73-136', '75-140', '94-163', '96-167', '97-169',
    '101-179', '140-221', '150-240', '151-242', '156-251', '158-254', '163-263', '171-275', '173-280', '217-329',
    '280-451', '290-468', '294-475', '298-483',
]) headings.set(id, 'west');
for (const id of [
    '286-461', '300-488',
]) headings.set(id, 'northeast');
for (const id of [
    '286-462', '300-487',
]) headings.set(id, 'southwest');

export function scotlandCameras(input: unknown) {
    const cameras = new Map<string, DrivingCamera>();
    for (const row of directory.parse(input).results) {
        const parsed = site.safeParse(row);
        if (!parsed.success) continue;
        const { sid, title, roadname: road, lat, lng, images } = parsed.data;
        for (const lens of images.split(',')) {
            const id = sid + '-' + lens;
            const view = headings.get(id);
            const name = !view && images.includes(',') ? title.replace(/\s*\($/, '') + ' · ' + lens : title;
            cameras.set(id, { id, name, road, view, point: [lng, lat], source: drivingProviderSources.trafficScotland });
        }
    }
    return cameraInventory(cameras);
}

// Snowgate Cameras publishes the sightlines. Traffic Scotland's snow-gate
// inventory supplies the gate locations, not the live road status.
export const snowgateCameras: DrivingCamera[] = [
    { id: 'braemar', name: 'Braemar snow gate', road: 'A93', point: [-3.393437, 57.001774], view: 'south',
        source: drivingProviderSources.snowgate, image: 'https://www.snowgatecameras.co.uk/braemar/image.jpg' },
    { id: 'glenshee', name: 'Spittal of Glenshee snow gate', road: 'A93', point: [-3.457272, 56.811971], view: 'north',
        source: drivingProviderSources.snowgate, image: 'https://www.snowgatecameras.co.uk/glenshee/image00003.jpg' },
    { id: 'strathdon', name: 'Cock Bridge snow gate', road: 'A939', point: [-3.229121, 57.164837], view: 'north',
        source: drivingProviderSources.snowgate, image: 'https://www.snowgatecameras.co.uk/strathdon/image.jpg' },
];

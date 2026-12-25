-- MySQL dump 10.13  Distrib 8.0.36, for Linux (x86_64)
/*!40101 SET NAMES utf8mb4 */;

DROP TABLE IF EXISTS `rv_clients`;
CREATE TABLE `rv_clients` (
  `clientid` mediumint NOT NULL AUTO_INCREMENT,
  `agencyid` mediumint NOT NULL DEFAULT '0',
  `clientname` varchar(255) NOT NULL DEFAULT '',
  `contact` varchar(255) DEFAULT NULL,
  `email` varchar(64) NOT NULL DEFAULT '',
  `comments` text,
  PRIMARY KEY (`clientid`),
  UNIQUE KEY `rv_clients_x` (`agencyid`)
) ENGINE=InnoDB;
INSERT INTO `rv_clients` VALUES (1,1,'Sam\'s Boats; Ltd','Sam','sam@boats.example','Pays (late), \"often\"\nCall first'),(2,1,'House',NULL,'',NULL);
CREATE TABLE `rv_users` (
  `user_id` int NOT NULL
);
INSERT INTO `rv_users` VALUES (1);
INSERT INTO `rv_affiliates` (`affiliateid`, `name`, `website`) VALUES
(1, 'Harbour News', 'https://harbour.example/'),
(2, 'Nowhere', '');
INSERT INTO `rv_campaigns` (`campaignid`,`campaignname`,`clientid`,`views`,`clicks`,`priority`,`weight`,`target_impression`,`activate_time`,`expire_time`,`revenue`,`revenue_type`,`block`,`capping`,`session_capping`,`status`,`companion`) VALUES (1,'Boat show',1,100000,-1,5,0,0,'2027-01-05 05:00:00','2027-02-01 04:59:59',5.0000,1,0,0,0,0,0),(2,'Everywhere',2,-1,-1,0,1,0,NULL,NULL,NULL,NULL,0,0,0,0,0),(3,'Old, by click',1,-1,500,-1,1,0,'2026-01-01 05:00:00','2026-02-01 04:59:59',0.5000,2,0,3,0,3,0);
INSERT INTO `rv_banners` (`bannerid`,`campaignid`,`contenttype`,`storagetype`,`filename`,`imageurl`,`htmltemplate`,`width`,`height`,`weight`,`url`,`alt`,`statustext`,`bannertext`,`description`,`block`,`capping`,`session_capping`,`status`) VALUES (1,1,'png','web','a1b2.png','','',300,250,2,'https://boats.example/show','A boat','','','Boat square',0,0,0,0),(2,1,'gif','url','','https://cdn.boats.example.com/b.gif','',300,250,1,'https://boats.example/show','','','','Boat two',0,0,0,0),(3,1,'txt','txt','','','',0,0,1,'https://boats.example/','','','Boats, ''cheap''.','Boat words',0,0,0,0),(4,2,'html','html','','','<script src="https://x.example/;"></script>',300,250,1,'','','','','A script',0,0,0,0),(5,2,'png','web','own.png','','',300,250,1,'https://harbour.example/about','Us','','','Our own',0,0,0,0),(6,3,'png','web','old.png','','',728,90,1,'https://boats.example/','Old','','','Old wide',0,0,0,0),(7,1,'png','sql','c.png','','',300,250,1,'https://boats.example/','Sql','','','Off now',0,0,0,1);
INSERT INTO `rv_zones` (`zoneid`,`affiliateid`,`zonename`,`zonetype`,`delivery`,`width`,`height`) VALUES (1,1,'Side bar',3,0,300,250),(2,1,'Words',3,3,0,0),(3,1,'Pop',3,2,300,250),(4,2,'Lost',3,0,300,250),(5,1,'Any size',3,0,-1,-1);
INSERT INTO `rv_ad_zone_assoc` (`ad_zone_assoc_id`,`zone_id`,`ad_id`,`priority`,`link_type`,`priority_factor`,`to_be_delivered`) VALUES (1,0,1,0,0,1,1),(2,1,1,0,1,1,1),(3,1,2,0,1,1,1),(4,2,3,0,1,1,1),(5,1,5,0,1,1,1),(6,5,6,0,1,1,1),(7,1,7,0,1,1,1),(8,3,1,0,1,1,1);
INSERT INTO `rv_acls` (`bannerid`,`logical`,`type`,`comparison`,`data`,`executionorder`) VALUES (5,'and','deliveryLimitations:Geo:Country','=~','US',0);

# Exocharts manual (mirrored 2026-08-18)

Pulled from the public Zendesk API: help.exocharts.com/api/v2/help_center/en-us/articles.json
168 articles. This is the FUNCTIONAL SPEC we build parity against - features, settings, ranges,
defaults. Reference only: do not copy their wording, palette, font or icons into the product.



---

## Why Rithmic Connection Does Not Support Market Order Aggregation

<https://help.exocharts.com/hc/en-us/articles/47181087684753-Why-Rithmic-Connection-Does-Not-Support-Market-Order-Aggregation>

Rithmic Market Data — Aggregated Market Big Trades
Warning: ExoCharts does not support Aggregated Market mode for Big Trades on Rithmic data connections. On Rithmic, Big Trades always runs in Limit mode, because Rithmic data can never match sweeps identically live and on reload. If you need reproducible aggregated sweeps, switch your data connection to dxFeed.
Here's why.
How Rithmic timestamps a trade
Rithmic provides both real-time and historical data through two completely different protocol messages, stamped by two separate clocks.
Real-time. A live tick comes in the LastTrade message (template 150). That message contains two different time sources:

-
ssboe / usecs — Rithmic's gateway clock, set when the gateway receives the message.

-
source_ssboe / source_usecs / source_nsecs — the exchange (CME) clock, passed along from the matching engine.

When processing the live feed, Rithmic timestamps each trade using its own gateway clock (ssboe * 1000 + usecs / 1000; microseconds truncated). It has the source clock available but does not use it for trade timestamps.
Historical. Recorded trades come in the ResponseTickBarReplay message (template 207), stamped with data_bar_ssboe / data_bar_usecs — Rithmic's data_bar clock, set when it writes the trade to its history database. This message does not carry the source clock. There is no source_ssboe, no nanoseconds, no trade id or order id. Its time-of-trade is given by two fields, data_bar_ssboe and data_bar_usecs, translated to milliseconds exactly like the live feed: data_bar_ssboe * 1000 + data_bar_usecs / 1000, truncated to the millisecond.
So the same CME trade gets timestamped twice — by two different Rithmic subsystems, at two separate points in the ingest process. There are two different clocks on Rithmic, not one clock read at two different times.
Why this produces a discrepancy
Both paths truncate microseconds the same way, so truncation is not to blame. The two feeds are given slightly different input. The trade is stamped several microseconds apart at the gateway versus when it's written to the history data bar, so ssboe / usecs and data_bar_ssboe / data_bar_usecs disagree before any truncation happens. Most of the time both truncate to the same millisecond. Occasionally the two timestamps land on opposite sides of a 1-millisecond boundary, and the truncated results come out one millisecond apart — one side sees the trade at …267, the other at …268.
This cannot be fixed after the fact, because:

- The historical message does not contain the exchange's source clock, so the two time streams share no common reference.

- The historical message contains no trade id or order id, so there's no way to match a live trade to its counterpart in the history feed.

- Historical trades are stored at millisecond precision only; the microseconds were thrown away when the database was written.

There is nothing left to compare against to realign the feeds.
And to be clear, CME is not at fault. Its MDP 3.0 matching engine timestamps every trade with a nanosecond TransactTime (microsecond precision) and assigns each trade a Globex order number. Both reach Rithmic on the live feed. Neither makes it out of Rithmic's historical trade message. The information needed to correlate live and historical trades exists at the exchange — it's lost inside Rithmic.
Effect on Big Trades
In Aggregated Market mode, Big Trades combine all trades at the same instant into a single volume "sweep." Grouping is done at the millisecond, so shifting a timestamp by one millisecond flips a trade's placement in the grouped data.
An extreme case: 8 contracts BUY at one price in one burst. By luck of the draw they all share one millisecond live, and ExoCharts shows a single 8-contract sweep. After reloading, Rithmic shifted the millisecond one way on some of those trades and the other way on the rest — five land on one side of the boundary, three on the other. The 8-contract burst you saw live is now two separate sweeps on reload, one of 5 and one of 3. If your display filter is set to "only show sweeps of 6 or more," you'll see one bubble live and zero bubbles after reload. Both feeds contain the same trades, at the same price, with the same volume, by the same aggressor side. The only difference is how they were grouped.
These are reproducibility issues, not data-accuracy issues, and they affect only Aggregated Market Big Trades, which buckets at the millisecond. Candles, footprint, volume profile, CVD, and Limit Mode Big Trades are all unaffected, because those group on price, aggressor side, size and sequence — and Rithmic reports all of those consistently live and on reload.
dxFeed is not affected
dxFeed does not have this problem. Each TimeAndSale event is given a single index when it enters the ticker plant, and the historical contract replays those same indexed events back out. One clock, one timestamp, both live and on replay. Truncation is deterministic — the same input always produces the same millisecond, and there is no second timestamp to contradict it. Aggregated Market sweeps reproduce exactly between live and reload on dxFeed.
This is why Aggregated Market mode is available on dxFeed. If your analysis requires reproducible aggregated market sweeps, dxFeed is the recommended connection type.
A note on Rithmic R | API+
R | API+ is Rithmic's native (non-WebSocket) API, offering microsecond-granularity live timestamps and access to advanced live market-data features. It does not resolve this issue. R | API+ and the R | Protocol API used here are two interfaces onto the same R | Trade Execution Platform — the same ticker plant and the same history plant. Historical ticks on R | API+ are served from that same history database, stamped by the same data_bar clock, with no source clock and no trade id. The divergence is a property of Rithmic's plant architecture, not of the API used to reach it, so R | API+ carries the identical live-vs-reload mismatch and aggregated sweeps still cannot be reproduced. It is an alternative for richer live data only — not a fix for aggregation. For reproducible aggregation, use dxFeed.
Reference
Sierra Chart reached the same practical conclusion. They do not support Rithmic market data, historical or real-time, and advise customers to use their own direct-from-the-exchange feed instead. Sierra Chart lists historical bid/ask volume — the aggressor-side data this feature relies on — as unsupported on Rithmic.
https://www.sierrachart.com/index.php?page=doc%2FRithmic.php


---

## "VCRUNTIME140_1.dll was not found" Error

<https://help.exocharts.com/hc/en-us/articles/43111177065489--VCRUNTIME140-1-dll-was-not-found-Error>

Troubleshooting: "VCRUNTIME140_1.dll was not found" Error
If you encounter an error regarding a missing .dll file when trying to install or run Exocharts, it indicates that your Windows system is missing specific standard libraries required to run the application.
The Error
When launching Exocharts.exe, a system error dialog appears stating:
The code execution cannot proceed because VCRUNTIME140_1.dll was not found. Reinstalling the program may fix this problem.
The Cause
This error occurs because the Microsoft Visual C++ Redistributable runtime libraries are either missing from your computer or are outdated. Exocharts relies on these official Microsoft components to function correctly.
The Solution
To resolve this, you need to download the latest redistributable package directly from Microsoft.

- Visit the official Microsoft support page: Latest supported Visual C++ Redistributable downloads

- Scroll to the section titled "Visual Studio 2015, 2017, 2019, and 2022".

-
In the table, locate the link for the x64 architecture:

- Link: https://aka.ms/vs/17/release/vc_redist.x64.exe

- Download and run the installer.

- Once the installation is complete, restart your computer.

- Launch ExoCharts again.

Note
If you are still experiencing issues after installing the x64 version, you may also try installing the x86 version from the same table, as some systems require both architectures to be present.


---

## Exocharts candle types quick reference

<https://help.exocharts.com/hc/en-us/articles/43038426977809-Exocharts-candle-types-quick-reference>

TIME-BASED
Milliseconds, Seconds, Minutes, Hours, Day, Week, Month, Session.
Standard candles.  
Starts UTC day start by default. 
Week starts on Monday.
Month Starts at Month first day.

 
QUANTITY-BASED (Rotational)
Tick:
Closes after X trades. 
Filters noise during low activity periods.
 Normalizes market attention per bar.
 
Volume  
Closes after X volume traded. 
Busy market = fast candles, quiet market= slow candles. 
Better than tick because 1 contract ≠ 500 contracts.
 
Delta 
 Closes when buyers vs sellers imbalance hits target delta. 
Pure aggression signal, great for momentum analysis.
 
 
RANGE-BASED
 
Range (HLR) 
Closes when price range (high minus low) reaches X ticks. 
Pure volatility measure.
 
RangeY (OCR) 
Closes when price moves X ticks from open. 
Catches directional moves.
 
Point & Figure
Classic reversal chart with orderflow data. 
Ignores time, shows only significant moves. 
1st param = box size, 2nd = reversal boxes (1-5). 
OFA style = 1 box, 
Classic = 3 box.
 
 
Trend-Reverse (TREV)
Asymmetric thresholds. Easy to continue trend, harder to reverse. 
1st param = continuation ticks, 2nd = reversal ticks. 
Typical ratio ~0.68
 (e.g., 10/15 or 20/30).
 
 
RENKO
True Orderflow Renko
Fixed-size bricks, new brick when price moves X ticks from previous close. 
2nd param = reversal boxes (Classic = 2 box). 
During high volatility creates many bricks rapidly
Use Normalize option to rate-limit if needed.
 
 
IMBALANCE BARS 
From López de Prado's "Advances in Financial Machine Learning" (2018), Chapter 2, pg 29-30.
Core idea: sample MORE during informed trading, LESS during noise.
 
Tick Imbalance (TIB)
Closes when |buyTrades - sellTrades| hits threshold. 
Random market has buys ≈ sells.
When imbalance builds, thats informed flow → new candle. 
Aggressive buying = many bars, sideways chop = almost none. 
Detects institutional accumulation/distribution.
 
Exocharts deploys Constant Imbalance Bars - a variant, which is actually preferred by many practitioners. 
The official definition by López de Prado states that the expected candle size should be calculated as an EWMA of T values of previous bars. 
However, in my experience and like other people, the sizes of the bars end up exploding (very big sizes of thousands of ticks) after a few itterations. 
The dynamic EWMA version has a known feedback loop problem:
threshold grows → more ticks needed → threshold grows more → infinity. 
 
Two advantages of the Exocharts version: it use actual trade direction (isBuy) not inferred tick rule - more accurate threshold avoids the explosion problem.
VIB is the same logic - just weighted by volume instead of tick count. 
So Exocharts implementation follows the core concept.
 
 
ENTROPY BARS (Exotica)
Based on Shannon's information theory (1948). 
Closes when "enough new information" arrives.
All volume concentrated at one price = low entropy = no new information = candle stays open.
Volume spread across many prices = high entropy = new information arrived = sample new bar.
 
Measures actual information content, not just activity.
Setting is Entropy × 100:
- 150 = 1.5 bits (~3 active price levels)
- 250 = 2.5 bits (~6 price levels)
- 350 = 3.5 bits (~12 price levels)
No other platform has this. Unique feature of Exocharts orderflow platform.
Ref: Shternshis et al. (2022) "Measuring market efficiency: The Shannon entropy of high-frequency financial time series"
 
Normalization Option
Available for non-time candles. Sets minimum candle lifetime in seconds.
Prevents flash crashes from creating 50 candles in 1 second. Even if threshold hit instantly, candle wont close until X seconds pass.
Example: Delta 500 + Normalize 3s = requires both delta threshold AND 3 seconds minimum.
 
Quick Summary

Type
Trigger
Use Case

Time
Clock
General trading

Tick
X trades
Activity normalization

Volume
X volume
Market participation

Delta
X net pressure
Momentum, orderflow

Range
X tick spread
Volatility normalization

RangeY
X from open
Directional moves

P&F
Reversal boxes
S/R levels, noise filter

TREV
Asymmetric
Trend following

Renko
Price bricks
Trend clarity

TIB
Tick imbalance
Informed flow detection

VIB
Volume imbalance
Institutional activity

Entropy
Information bits
Research, regime detection

 
"Time bars should not be used because markets do not process information at a constant rate." 
- López de Prado, AFML


---

## Home & Charts Window Overview | Part I

<https://help.exocharts.com/hc/en-us/articles/42924906363793-Home-Charts-Window-Overview-Part-I>

Description:
This guide provides an overview of the Exocharts Home interface and Charts window, explaining the main navigation areas, core settings, and the Connection Manager. It is designed to help new users quickly understand where key functionality is located.

Overview
The Home and Charts window is the starting point of Exocharts. From here, you access charting, DOM, embedded web tools, global application settings, and data connections. This article focuses on orientation and high-level behavior rather than detailed configuration.
Key Features

- Home navigation with Chart, DOM, and Web modules

- Global application settings affecting all charts

- Connection Manager for exchanges and data feeds

- Quick access to logs, shortcuts, sessions, and workspaces

Step-by-Step Guide
1. Home Window Navigation
When Exocharts starts, the Home window displays three primary options:

- Chart – Opens the main Desktop Chart with full customization.

- DOM – Opens the Depth of Market view, including order flow and execution-related settings.

- Web – Embeds web-based platforms or execution terminals directly inside Exocharts.

The primary focus of most workflows is the Chart option, which launches the main charting environment.
2. File Menu
From the left side of the Charts window:

- File – Includes basic actions such as re-centering all windows.

- Recenter Windows – Restores window positions if layouts become misaligned.

- Logout / Exit – Ends the current session.

These options are utility-focused and used infrequently during active trading.
3. Settings Menu
The Settings menu controls global application behavior.

- Enable Global Cursor
Synchronizes the crosshair across all open charts and panels. Moving the cursor on one chart mirrors it on others.

- Enable Global Mirroring
Mirrors cursor movement and interactions across charts in a similar manner to the global cursor.

- Use Borderless Windows
When enabled, removes the native operating system window borders.
When disabled, Exocharts uses the native OS window frame, which may be preferable for window snapping tools.

- Use OpenGL instead of DirectX
Automatically configured by Exocharts. It is recommended to leave this unchanged.

- Auto Load Background Charts
Automatically loads charts that are opened in the background, useful when working with multi-chart workspaces.

- Always on Top
Keeps all Exocharts windows above other applications.

Most of these settings are optional and depend on personal workflow preferences.
4. Manage Menu
The Manage section contains advanced configuration tools.
Connection Manager

- Used to connect exchanges and external data feeds.

- Supports crypto exchanges such as Bybit and BitMEX, as well as external market data feeds.

- After logging into a data provider, use Download Instruments to load available symbols.

- The Connection Manager can also be accessed from the Symbol Selector, but the Manage menu is the fastest path.

Shortcut Manager

- Central location for configuring hotkeys and custom shortcuts.

- Covered in detail in later workspace and template guides.

Session Manager

- Used to create and manage custom trading sessions.

- Allows full customization of session definitions.

5. Data Menu
The Data section is primarily used for diagnostics and support.

- Logs – Generates Exocharts log files for troubleshooting.

- Data Folders – Shows storage locations for market data and logs.

This section is typically only used when reporting issues to support.
6. Help Menu
Provides direct access to:

- User manuals and documentation

- Account and data feed links

- Bug reporting tools

This is the recommended starting point when encountering platform issues.
7. Workspaces and Status Panel
On the right side of the interface:

- Workspaces – Manage and switch between saved layouts.

- Connections Status – Displays active connections and whether they are live.

- Version Info – Shows the currently installed Exocharts version.

- Minimize / Maximize Controls – Control visibility of tabs and panels.

Important Notes / Pro Tips
!NOTE
After connecting to an external data feed, always click Download Instruments to ensure all symbols are available.
!NOTE
Global Cursor and Mirroring are most effective when working with multi-chart layouts and comparative analysis.


---

## Introduction

<https://help.exocharts.com/hc/en-us/articles/42900400497297-Introduction>

Overview

The Trading Execution section describes how trading actions are performed within Exocharts Desktop, including order placement, execution behavior, position management, and related controls.

This section focuses exclusively on the functional and technical aspects of executing trades through the platform. It explains how the trading interface operates, how orders are created and managed, and how positions are controlled using the available tools.

Scope of This Section

Trading Execution documentation covers the following areas:

- Connecting trading accounts and configuring execution-related settings

- Understanding the trading interface and its components

- Placing and managing orders using the order form and chart trading

- Managing open positions, including take profit and stop loss

- Amending and cancelling orders through the trading panels

This section applies only to trading functionality and does not cover charting, analysis tools, or market data configuration.

Trading-Specific Terms

Trading functionality within Exocharts is subject to specific terms and conditions that apply only to trade execution and position management.

Before using any trading features, users should review the Trading Terms of Service to understand execution behavior, limitations, and responsibilities associated with placing and managing trades through the platform.

Important Notice

Exocharts provides trading tools and execution interfaces only.
Exocharts does not provide trading advice, trading strategies, or financial recommendations.

All trading actions are executed through connected third-party exchanges. Users are solely responsible for their trading decisions, order parameters, and risk management.

How to Use This Section

Articles in this section are structured to follow the typical trading workflow, from initial setup through order placement and position management.

It is recommended to read the articles in order, especially for users who are new to executing trades through Exocharts.


---

## Grammarly (or other apps) interfering with Exocharts on macOS

<https://help.exocharts.com/hc/en-us/articles/40587193820689-Grammarly-or-other-apps-interfering-with-Exocharts-on-macOS>

Grammarly (or other apps) interfering with Exocharts on macOS
Issue
When Exocharts is installed on macOS alongside Grammarly (or potentially other similar apps), an interference may occur due to macOS Accessibility permissions.
Observed issues
If Grammarly has Accessibility access enabled under System Settings → Privacy & Security → Accessibility, you may notice the following issues in Exocharts:

- Charts load significantly slower than usual.

- The application becomes temporarily unresponsive after launch (menu buttons and drawing tools inactive for up to a minute).

- Opening the “Pair Selector” or menu panels may result in empty windows.

Cause
The Grammarly desktop app (and possibly other apps with Accessibility access) interferes with Exocharts’ UI rendering on macOS.
Solution
To fix this issue:

- Open System Settings on your Mac.

- Go to Privacy & Security → Accessibility.

- Find Grammarly in the list.

- Toggle off its Accessibility access.

- Restart Exocharts.

After disabling Grammarly’s Accessibility access, Exocharts should start and function normally.
Note
So far, this issue has been confirmed only with Grammarly. However, if you notice similar behavior and have other apps with Accessibility access enabled, try disabling them one by one to identify the conflicting application.


---

## @Luckshuryy Session orderblock template RELEASE

<https://help.exocharts.com/hc/en-us/articles/19302856376593--Luckshuryy-Session-orderblock-template-RELEASE>

Session orderblock template RELEASE

(Exocharts Desktop)

whats included:

*cluster type - oi removed vs oi created
*text type - new shorts vs new longs
*custom session times

to receive - like & reply to this post (ensure dms are open)

quick video about template below 👇 pic.twitter.com/o9KoaqNP6X

— Luckshury (@Luckshuryy) October 11, 2023


---

## How to unsubscribe?

<https://help.exocharts.com/hc/en-us/articles/18502141922705-How-to-unsubscribe>

How to unsubscribe?

 

At the moment, the option to cancel your subscription’s auto-renewal is not yet available in the user profile menu. We are actively working on adding this feature and expect it to be available soon.

In the meantime, to cancel the auto-renewal, please contact us by clicking the “Support” button below. Our team will process your request within 24 hours (during business days).


---

## What is your refund policy?

<https://help.exocharts.com/hc/en-us/articles/13606660351761-What-is-your-refund-policy>

What is your refund policy?
At Exocharts, we are committed to maintaining clear and transparent subscription and refund terms. Please review the following policy carefully.
Refund eligibility
Only the initial purchase is eligible for a refund request, and the request must be submitted within 7 days of the initial purchase date.
Non-refundable cases
Subscription auto-renewals are not eligible for a refund. It is the responsibility of each user to manage their subscription settings and cancel the subscription before the renewal date if they do not wish to continue.
Refunds are also not provided in cases where the reason is simply a change of mind or forgetting to cancel the subscription.
Refund amount
If a refund is approved for an eligible initial purchase, it will be issued for the original payment amount minus applicable taxes and a processing fee. The processing fee covers administrative and payment handling costs and may be up to 10 percent of the purchase amount.


---

## GEOFENCE and VPN issues

<https://help.exocharts.com/hc/en-us/articles/13356771090193-GEOFENCE-and-VPN-issues>

We have observed that many of Exocharts' users utilise VPNs, which can occasionally result in data feed errors due to geofencing restrictions or incorrect VPN configurations. In this article, we provide guidance on configuring VPNs for different circumstances.

Firstly, it is important to note the differences between Exocharts' desktop and web platforms. On the web version, geofencing restrictions are not applied as all data passes through intermediary Exocharts servers located in restriction-free areas. In the desktop version, a direct client-server connection is utilised, necessitating the use of a VPN to override geofencing restrictions.

The VPN service can be used even if the user is not in a restricted area. In such cases, it is essential to ensure that the VPN server being used is not located in a restricted area. For a list of restricted areas for Bybit, please follow the link below: https://www.bybit.com/en-US/help-center/bybitHC_Article?id=360039750013&language=en_US.

If you are using a server from the restricted area list, you must add an exception for Exocharts. Please see below for a configuration example using NordVPN software, although other application configurations should be similar.

1. How to add an exception for Exocharts:

If you are accessing the Bybit exchange from a geofenced area, you must use a VPN software. We recommend NordVPN (https://nordvpn.com/) as a reliable and user-friendly option, although any VPN can be used if properly configured.

The VPN installation process is straightforward; simply follow the on-screen instructions. After installation, select a restriction-free area for VPN rerouting. If you want to use the VPN exclusively for Exocharts, please follow the instructions below.

2.  How to configure VPN for Exocharts only:


---

## Basic concept

<https://help.exocharts.com/hc/en-us/articles/12476160004497-Basic-concept>

Stacked Imbalances will show areas of multiple & consecutive imbalances that occur either on the bid or the ask side.

These areas can be viewed as important support/resistance levels as it is where participants market sold or bought into price. So when the market revisits those levels, the same participants may come to participate again to potentially defend the level.


---

## TSize main settings

<https://help.exocharts.com/hc/en-us/articles/12475932771473-TSize-main-settings>

_(empty article body)_


---

## Grid, Cursor settings 

<https://help.exocharts.com/hc/en-us/articles/11118962878353-Grid-Cursor-settings>

Grid, Cursor settings: 

Grid, Cursor settings can be found via the following: 

> Right-click on your charts screen that you would like to change. 

> Select "Chart Settings"

> Select the "Grid, Cursor" category on the left hand side. 

1. Show X/Y grid - 

Enabling this setting applies vertical and horizontal lines to your charts screen to act as a grid. Enable the box on the left to show vertical lines, and the box on the right to show horizontal lines. They can be displayed individually or together. 

 

2.  Grid type - 

Alter this setting allows you to change the frequency  and style of the grid lines on your chart (if  above setting is enabled). The following styles are accessible via this setting: 

 

3. Show Session grid - 

Enabling this setting displays a vertical line on your chart which helps you to distinguish between separate sessions on your charts screen. The placement of this is based of your charts session setting, which can be found be going to > Chart settings > Session. 

 

4. Session grid type - 

Alter this setting to change the frequency and appearance of your session grid lines ( if enabled). the following options are accessible via this setting:

 

5. Session End labels - 

Enable this setting to apply a label of your charts time zone at the end of each session. 

 

6. Repeat background for indicators - 

 Enable this setting to apply your main charts screens background to all your indicators on your chart. This makes your chart appear more seamlessly. 

 

7. Enable Global Cursor (for this chart) - 

This setting allows you to see the same price and time on one chart, that will be reflected onto any other charts on your current workspace. This is seen via the use of the cursor movement. Wherever you move your cursor will be reflected onto any other screens on your current workspace.

 

8. Inverse scroll zoom - 

Enabling this setting will reverse the zoom in and zoom out functions, which is dependent on the scroll.  To zoom in will now require you to scroll backwards and vice versa to zoom out.

 

9.  Zoom to cursor - 

Enable this setting to control the area you zoom into and out of on your charts screen. With this setting enabled your chart will zoom in and out to the area your cursor is placed on your chart.


---

## Font, Candle settings 

<https://help.exocharts.com/hc/en-us/articles/10749075334929-Font-Candle-settings>

Font, Candle settings:

Font, Candle settings can be found via the following:

> Right-click on your charts screen that you would like to change.

> Select "Chart Settings".

> Select the "Font, Candle" category on the left hand side.

1. Chart Font -

Select this setting in order to alter the appearance of the text used on your charts screen. The following fonts are available to choose from: 

2. Short Numbers - 

Enable this setting to abbreviate larger numbers that typically appear on your chart. Numbers above 1000 become abbreviated to values represented by "k"=1000 "m"=1,000,000 and "B"= 1,000,000,000.

 

3. Axis font size - 

Altering the numerical value of this setting allows you to change the size of the text used on your charts axis. Typically the axis displays time against the price of an instrument.

 

4. Minimum cluster height to show text - 

Altering the value for this setting allows you to change the height of the cluster (when clusters are enabled) required to show the values within the cluster. By increasing this settings values, text values are show if the clusters heights are increased. 

 

5. Cluster auto-font size maximum - 

Adjusting this settings values, will consequently change the maximum possible size of text values shown on your charts screen. 

 

6. Cluster auto-font size ratio height / width - 

 This setting has 2 values in which both can be adjusted. The box on the immediate left functions, to allow you to change height of auto font, whilst keeping the value of the width constant. By doing so the left box serves to allow you to alter the general height of each cluster  required for the specific text size to be displayed. Vice versa for the box on the right however instead of the height of clusters changes the width required for auto text size to be shown.

 

7. Direction Candle thick - 

Enable this setting to thicken the borders of your candles printed on your chart. This only applies to candles that have direction and not candle with no direction (i.e. embed).

 

8. Side / embedded candle clustered - 

Enable this setting to embed any candles that show clusters on your charts screen. 

 

9. Always show last candle H/L/Range - 

Enable this setting displays the values of the candles highs and lows of your current candle, as well as the range of this candle shown in brackets. 

 

10. Candle Limit for Order flow data - 

This value evidently is the minimum amount of volume required within a candle for order flow statistics to be shown. If adjustments are made tot his setting you will need to rebuild your chart so that it can be reconfigured to the chosen values. 

 

11. Indicator Auto-Scale padding % - 

 Altering the numerical value of this setting allows you to change the way in which exo-desktop auto scales indicators. Evidently increasing values stretch the indicator scales by a greater amount each time, and vice versa for decreasing values. 

 

12. Show Candle Statistics - 

Enabling this setting will display statistics of each candle including: Volume, Delta and the Highs and lows price. This is given to you above each candle and the statistics shown can be modified.


---

## Previous Month Settings

<https://help.exocharts.com/hc/en-us/articles/9990061301905-Previous-Month-Settings>

Previous Month Settings

In order to see what the following rows and columns of adjustable boxes represent please head to the prior article on "Last Price Settings".

1. Enable previous month - 

Enable the previous month setting to show markers that are related to the previous month levels. Altering the colour of the box on its left, will in turn change the colour of all of your previous month markers.

2. Extend Left - 

Enabling this setting stretches all previous month markers to the far left hand side of your charts screen.

3. pmOpen - 

Enable this auto-marker to display the location of the previous month's candle open on your chart.

4. pmHigh - 

Enable this setting to display the location of the previous month's highest price level.

5. pmLow - 

Enable this setting to display the location of the previous month's lowest price level.

6. pmEQ - 

Enable this setting to display the location of the previous month's equilibrium (equilibrium being the 50% of the previous month's fluctuation).

7. pmPOC - 

Enable this setting to display the previous month's POC (POC being the Point of Control where the most volume during the previous month has been). (based off tick setting).

8. pmVAH - 

Enable this setting to display the VAH of the previous month's range. (based off tick setting) 

9. pmVAL - 

Enable this setting to display the VAL of the previous month's range. (based off tick setting) 

10. Show Lines / Dashed - 

Enable the box on the left to enable all the previous month's auto-markers to have horizontal lines protruding from them in a horizontal manner.  Enable the box on the right, in order to  make the lines appear as dashed lines. 

11. Show Labels / Bordered - 

Enable the box on the left to have labels on each of your previous month's auto-markers based on their heading (i.e. pmHigh). Enable the box on the right to create a border on the enabled labels. 

12. Show Prices / Bordered - 

Enable the box on the right to display a highlighted box which indicates the precise price that each previous month auto-marker lies at. 

13. Daily tick * (sync with chart) - 

Enable this setting to synchronise the ticks for the previous month's auto-markers with the tick used for your chart. 

14. Daily Tick * - 

Alter the numerical value of this setting in order to adjust the ticks used to calculate the previous month's auto-markers. 

15. Use Raw POC - 

Enable this setting to base your previous month's POC off the standard 1 tick (raw) value.


---

## How do I configure the Exoxharts start-up template on the web platform?

<https://help.exocharts.com/hc/en-us/articles/8011035883025-How-do-I-configure-the-Exoxharts-start-up-template-on-the-web-platform>

**How to Set Up the Exocharts Web Startup Template**

You can modify and save the default startup settings in the Exocharts web application. This ensures that each time you open the application, your saved default settings will be loaded. You can use a template or any settings to save as your default startup settings. Follow the guidance below:

1. Navigate to the Template menu.

2. Select the desired template.

3. Load the template.

4. Save as default.

The next time you close and reopen Exocharts, your chosen template will automatically load as the startup template.


---

## Why am I seeing wrong volume in Exo Desktop Bybit BTC/USDT vs Exo Web?

<https://help.exocharts.com/hc/en-us/articles/8010828712593-Why-am-I-seeing-wrong-volume-in-Exo-Desktop-Bybit-BTC-USDT-vs-Exo-Web>

This is due to Exo web having already having synthetic volume set for that specific contract on the web version. Whereas, on the Exo Desktop you have to adjust a setting to get the values which would be equivalent to what you are seeing on the web version. 

This is due to the data being sent from the exchange to the Exo platform and then having to convert it over to give us synthetic volume values. To do this follow the following steps :

- Right click , Chart settings

- Data Source --> Use Synthetic Volume checked

- Synthetic Volume mode -
- For linear contracts (BTC/USDT) select (Volume * Price) to show the value as USD(T)
- For inverse contracts such as (BTC/USD) select (Volume / Price) to show the value in BTC (For this example)

Note : When selecting this you will be required to rebuild chart to see changes made.


---

## I could not change time frame on Exo desktop

<https://help.exocharts.com/hc/en-us/articles/7950206034449-I-could-not-change-time-frame-on-Exo-desktop>

Every time I try to change the days on my charts and save my workspace, it does not change. I closed and opened Exo Desktop, which still doesn't change the time frame. Do you know what the fix for it is? 

 

Changing the candle time frame on the desktop version is different from the web version, because of the different selection menu. After selecting the time frame, the web version loaded straightforwardly.

The desktop app time frame selection menu is divided into three parts: Lookback, Type, and Period. In order to change the Lookback and/or Type of the time frame, any value from the period column should be selected for confirmation. 

Exocharts Desktop Pro candle time frame selection steps:

1. Select Look back period - optional

2. Select candle period type - optional

3. Select candle period - mandatory

 

So to conclude:

On Exo-desktop, the Time Frame of your charts candle rotational period, is given the name “Period”. In order to change any setting such as “look-back” and “Period”, choose your desired “look-back”, then to confirm choose your desired “Period”. When changing only the “Period” of your chart, you can simply click on a new value on your charts “Period” area, configuring the amount through the “Type” setting.


---

## Why are rekt bubbles in the wrong place on Bybit?

<https://help.exocharts.com/hc/en-us/articles/7551006827793-Why-are-rekt-bubbles-in-the-wrong-place-on-Bybit>

To understand this we must understand how liquidations work on Bybit.

Liquidation, is the closing of a trader’s position due to the loss of all, or nearly all, of said trader’s Initial Margin. This is due to the use of leverage and because the trade is made with a contract whose price is derived from an asset and not the asset itself.

When you are given a liquidation price on Bybit, that is not the exact price at which the exchange will execute your liquidation for that specific trade they more so execute your liquidation when price gets within a certain % of that liquidation price you are given.That price in which is actually executed is when you will see a liquidation bubble occur.

Take this for example (see image below)

1 - You can see the high of the candle where we get the rest bubble occur is $23611 

2 - Volume and price of the liquidation show us that 61k contracts were liquidated where that individuals liquidation price was at 23726

so how does this make sense? 

With what is now explained above, within that candle forming (high at $23611) price has hit within the range of % in which Bybit would execute liquidation on the individual who has their liquidation price at $23726, Exocharts is not showing incorrect values this is just the way in which liquidations work, you will not be liquidated at your exact given liquidation price but more so within a tiny % of that.

Exocharts simply shows you when the person with that liquidation prices liquidation is actually executed, hence you may show that price liquidated a level it never came up to but that is not actually the case , as now explained above.


---

## What tick size should I use?

<https://help.exocharts.com/hc/en-us/articles/7550853289233-What-tick-size-should-I-use>

What tick size should I use?

 

What is a "Tick size":

An asset's tick size refers to its minimum price movement in the market. For example, the tick size of Bitcoin is $0.5 USD, meaning that the smallest amount the price of Bitcoin can fluctuate is $ 0.5 USD.

The purpose of having tick sizes in crypto markets, is that it creates discrete price levels, in which balance price priority with time priority. If the tick size is too small then there is too much weight given to price priority so there is less of an incentive to people in the market to post their orders in advance as people would be able to jump ahead of them by changing their price by a minute fraction. Conversely if too large, then time priority is given a larger advantage. Hence the size of a tick, is there to balance time and price priorities.

"Tick size" application:

Tick sizes depend on volatility, the selected instrument, the time frame selected, price increments, and the candle period you are looking at.

There is no rule of thumb if, for example, there is more volatility and you look at small periods like 10 seconds. A recommended tick size is 1-2. If you're looking at a 5 min chart, then 2-5 ticks. If 4 HR, then 5-10 ticks, etc.

For CME/MES and other non-crypto instruments, always start with 1 tick and increase only if you need to compress data a little, it will rarely need more than 4 ticks. 2-3 ticks is very convenient in regular trading hours, 1-2 ticks in extended trading hours.

For TPO you almost always want to be using something higher than 8 ticks and then adjust according to previous profile height as you may want to increase it.

So it's not a static requirement that's why we have put Tick * +- buttons on most convenient space in the chart, for you to be able to adjust at any time for any changing market condition. (edited)
[12:51]

Advantages and disadvantages of different tick sizes:

An advantage of using different tick sizes, is that it allows you as a trader, to zoom in to the FPBS occurring at different price levels, within your candles rotation period to gain more information, as well as reducing the amount of noise within your charts candles.

For instance when on a more local timeframe I would recommend lower tick sizes as it allows you to extract information from levels within the lower time frame candles. When lowering your tick size, if the assets tick is say $0.05 such as ETH, then having a tick size of 40 should show increments of price within a candle every $2. 

A disadvantage of different tick sizes is that one may find it difficult, to understand what tick sizes to use depending on the asset and rotation period, concluding in having either too much information on their chart in which complexes their analysis or not enough. Fortunately, this can be easily fixed by simply increasing your charts tick size.

Recommendations-

Local Time Frame (>5min)- Tick size of 20 and 12 recommended 

Sub-local Time Frame (>30min)- Tick size of 40-80 recommended

Mid Time Frame (>4h)- Tick size of 100-200 recommended 

> Would not recommend a certain tick size for time frames above 4h, however nothing less than 200.

Volume (5M)- 5tick and 10tick recommended (BTC only)

Key to note: Quantity-based chart ticks are different for each coin you use. Would recommend that you experiment with different sizes, until it meets the requirements of your trading preferences.


---

## Why ExoCharts and Trading View markers are different /vah/val/poc/etc?

<https://help.exocharts.com/hc/en-us/articles/7550730748433-Why-ExoCharts-and-Trading-View-markers-are-different-vah-val-poc-etc>

What causes this to happen?

The most common answer to this is mainly due to the different tick sizes used on charting platforms (TradingView) when compared to your ExoCharts tick size.

A tick is representative of the smallest increment in which the price of an asset can change, therefore the tick of an asset varies. 

The VA’s of a selected area of price (VAH/POC/VAL) from the charts on Trading View, when using tools such as the fixed range volume profile and session profile, are programmed similarity to that in ExoCharts in calculating these levels based off of value area volume and tick size.

 

What can I change to make them equal?

 - Value Area Volume:

First of all, the Value area volume of the profile may be different. The value area volume is the price range in which a specified percentage of the total volume of the profile was traded. The default on ExoCharts is set at 68%, as this approximates one standard deviation from the POC (Point Of Control). However on trading view this default is set at 70%, which would alter the VAH’s &VAL’s of a profile. This can be modified in trading view by double clicking on the profile to enter settings and changing the setting at the bottom named: “Value Area Volume” and changing the value to 68 so it mimics that of ExoCharts. 

 - Tick size- Dynamic Profile:

In order to change the tick size of a profile on Exo desktop, once you’ve pulled a dynamic profile using the toolbar on the left hand side, double click on the corner. This should direct you to its settings, where you should notice there is no area to change its tick size. This is because the tick size of that profile is based upon the tick size your chart is set at. So to change its tick size you must change the tick size of your chart, in the top section of your border.

For Trading View, you want to go to the settings of your profile and make sure that the rows layout setting is set on “ticks per row” as the default is set at “number of rows”. Now you can change the tick size to be the same as Exo’s.

 - Other Profile VA’s:

For other profiles, in Exo desktop double- click on “Mrk” settings found on the left toolbar of the application. This should direct you to settings and auto-markers where common profile VA’s are shown such as previous and developing: day, week and month. At the bottom, you are able to change the tick size. I would recommend a larger tick size per period chosen .i.e. monthly tick size larger than daily.

 

Are there any other reasons why my VA’s are different from the chart?

To put it simply, yes. Another reason why the VA’s may differ from an original Trading View chart is that of the use of a TPO chart on Exo where the VA’s are based off from time instead of volume (volume overlay can also be added for better data), hence the values represented are based off an entirely different data source than say Trading View, on a volume profile.


---

## Main settings

<https://help.exocharts.com/hc/en-us/articles/5821767290129-Main-settings>

_(empty article body)_


---

## Main settings

<https://help.exocharts.com/hc/en-us/articles/5821696539921-Main-settings>

1.- Show VWAP: Select to show VWAP with stDev's on your current chart. When unticked, hides VWAP.

 

2.-  WVAP mode: (Bases VWAP off selected mode)-

Available modes- 

Session: VWAP reconstructs at UTC 00:00

Exchange Day: VWAP reconstructs based on the day of the selected exchange

Exchange Week: VWAP reconstructs based on the week of the selected exchange

Exchange Month: VWAP reconstructs based on the month of the selected exchange

UTC+00: VWAP reconstructs at UTC 00:00

Visible Range: VWAP reconstructs based on the selected lookback of your chart

Full data: VWAP calculations based off entire lookback data.

Chart day: VWAP reconstructs at 00:00 based on current time zone.

Chart Week: VWAP reconstructs at 00:00 on the Monday of each week based on current time zone

Chart Month: VWAP reconstructs at 00:00 on the 1st day of each month based on current time zone.

 

3.- Show VWAP line: Select to show only the VWAP line. Click box beside, if you wish to change the colour of your VWAP.

 

4.- VWAP line width: Click box to adjust the width of your VWAP's line (does not adjust stDev line widths). Select up/down arrows beside the box to adjust VWAP width in increments of 1.

 

5.- VWAP Dash custom/ defined: Click on box to enable an Exo desktop custom- dashed VWAP. Once selected you are able to alter the size of the dash intervals by changing the number in the box beside it (This box is only displayed once you have selected the Dash custom setting).  

VWAP defined previews the look of your VWAP in a boxed area. Select this area to select your own VWAP aesthetic.

 

6.- Show naked VWAP: Enabling the naked VWAP, uses the VWAP's closes, based on the current VWAP mode, and plots an extended horizontal line if the VWAP close has not been revisited by price. 

 

 7.- Naked VWAP dash: When naked VWAP setting has been selected, the naked VWAP dash setting can be selected so that the naked VWAP appears as a dashed horizontal. The box beside allows further options for the look of your naked VWAP.

 

8.- Naked VWAP line width: adjust the line width of your naked VWAP (increasing the number increases the width).

 

9.- Reset default: The reset default setting resets any adjusted settings to the original default.


---

## Exocharts downloads

<https://help.exocharts.com/hc/en-us/articles/5466518923281-Exocharts-downloads>

Latest download versions:
v3.7.0
Windows: Exocharts-Setup-3.7.0.exe
Mac ARM: Exocharts_3.7.0_M1_ARM.dmg 
 
Release notes
 
Previous download versions:
v3.5.50
Windows: Exocharts-Setup-3.5.50.exe
Mac ARM: Exocharts_3.5.50_M1_ARM.dmg 

V3.5.20
PC Windows 10+: 3.5.20 64bit (Beta)
MacOS: 3.5.21 - Mac ARM (Beta)


---

## `Program Files` installation folder restrictions

<https://help.exocharts.com/hc/en-us/articles/4412067298449--Program-Files-installation-folder-restrictions>

`Program Files` installation folder restrictions.

 

ExoCharts does not support installing the `Program Files` and `Program Files (x86)` folders.
Exocharts is heavy data-driven software. Due to our integrity requirements, we need to collect market data in the Exocharts installation folder. The operating system security layer restricts Exocharts from writing into system folders. Therefore we don't support the installation to the 'Program Files' and' Program Files (x86)' folders.

The benefit of this it's easy to maintain multiple running instances. Simply copy the `Installation Folder` to another location and run another instance from there. If you need to upgrade the copy of the instance, copy and paste everything from the original installation folder, except `DAO` Folder.

The 'DAO' folder contains: all the user data, templates and downloaded market history.


---

## Home window overview

<https://help.exocharts.com/hc/en-us/articles/4409664045969-Home-window-overview>

Home window overview

The home window appears on the first run of the Exochart Desktop Pro software or whenever a new tab is opened. 

1 - Top menu:

          File:

                  - Quit: closes the program;

                  - Log out: logs you out of your current account

          Edit:

                  - Manage Trading sessions...: refers to trading sessions management (add or delete). Please note the built-in trading sessions could not be deleted or edited;

                  - Video settings - refers to video driver for rendering selection options (Autodetect, Direct X11, OpenGL, Enable V-Syn) and shows GPU information;   

                  - Clear web cache: deletes the information automatically stored to your device when opening the desktop app if any web tabs are in use.

          Help:

                   - Bug Report: weblink to the bug and feature request submission form;

                   - Exocharts Pro manual: weblink to Exocharts FAQ and user manual;

                   - My Account: weblink to Exocharts web platform, account information page;

                   - Recenter all workspaces: brings all workspaces to the centre of the primary monitor. Alternatively, workspace could be recentered by pressing shortcut key -  Ctrl-P;

                   - Log console: opens log console where desktops code is written;

                   - Data Folder: opens Exocharts desktop data folder location on the hard drive of the PC/Mac you are using;

            Workspace:

                   - Save as Workspace: If tabs are open in app, save current templates that are open as a labelled workspace.

                   - Import workspace: Import a saved workspace from your PC’s hard drive.

                   - Export workspace: If tabs are open in app, export the current workspace to storage.

                   - Manage workspaces...: refers to workspace selecting, saving, and overwriting. 

                   - Create a new workspace: refers to creating a new empty workspace;

              

2 - Shows exchange connection status;

3 - Shows software version display;

4 - Standard windows control menu: Fullscreen, Minimise, Maximise, Close buttons;

5 - Opens new Tab;

6 - Window type selection: 

          Chart: opens charting window;

          DOM: opens DOM window.

          Web: opens built-in 3d party applications selection menu.

7 - Tab name: shows selected pair symbol;


---

## How can I change the timezone of the chart?

<https://help.exocharts.com/hc/en-us/articles/4409276823313-How-can-I-change-the-timezone-of-the-chart>

How can I change the timezone of the chart?

Web

1. Click on Settings at the top of the top-left menu.

2. Navigate to the Chart tab.

The timezone can be adjusted by incrementing the GMT Offset.

 

Desktop

1. Right-click on a chart

2. Click on Chart Settings

3. The timezone can be changed in the Session section.


---

## Will web premium grant access to the Exocharts Pro version?

<https://help.exocharts.com/hc/en-us/articles/4409282256145-Will-web-premium-grant-access-to-the-Exocharts-Pro-version>

Will web premium grant access to the Exocharts Pro version?

 

From May 1st, 2023, the premium web subscription will no longer provide access to Desktop Pro. However, with the Desktop Pro subscription, users will be granted access to the web platform.


---

## How do I upload a template? 

<https://help.exocharts.com/hc/en-us/articles/4409280756113-How-do-I-upload-a-template>

How do I upload a template?

 

Web-version:

From the top left menu, select  Tpl. -> Import -> paste text file content.

 

Desktop Pro version:

From the top left menu, select  Tpl. -> Import File -> select file.

Using the desktop version, you have an additional option to import templates from the Web version. To do that,  from the top left menu, select  Tpl. -> Import Web

 

Video guide:


---

## Do you accept cryptocurrency payments?

<https://help.exocharts.com/hc/en-us/articles/4409265179281-Do-you-accept-cryptocurrency-payments>

Do you accept cryptocurrency payments?

 

No, we currently do not accept payments in cryptocurrency due to tax legislation requirements. Please use other payment methods by card or PayPal.


---

## Exocharts is freezing on my MacBook!

<https://help.exocharts.com/hc/en-us/articles/4409011065873-Exocharts-is-freezing-on-my-MacBook>

Exocharts is freezing on my MacBook!

If you are using the web version of Exocharts on MacOs, we recommend you to use the Safari browser, instead of other browsers. 

Additionally, you could try Exocharts Desktop Pro beta software.


---

## Cluster type settings

<https://help.exocharts.com/hc/en-us/articles/4408894918673-Cluster-type-settings>

Cluster type settings

 

Clusters settings changes candle internal data output type. In Exocharts, besides the regular display shown on your candle, the additional information about the candle source data could be displayed in different view profiles: Volume, Delta, Bid-Ask, as well as clustered volume and delta or laddered delta.

Each of these cluster types, review different aspects of information within each candle printed, in order to assist you with analysing order flow.

For example, the volume profile cluster reveals a spread of volume on a candle throughout the candles rotation period. The volume profile cluster, can be used to find the Point of control (commonly known as the POC, distinguishable by the highlighted red volume bar) of a candle, at the price of where most volume was extracted.

1 - Void: empty candle displayed;

2 - Volume Profile: display total volume traded at specific prices, during the candle rotation period;

3 - Delta Profile: display the difference between the volume bought and the volume sold at each price point within a candle;

4 - Bid-Ask Profile: display volume traded on the buy and the sell sides;

5 - Volume Cluster: display total volume traded at specific prices in colored clusters;

6 - Delta Cluster: display difference between the volume bought and, in fading colored clusters;

7 - Delta Ladder: delta clusters displayed in two columns clusters;

8 - Delta Ladder profile: delta displayed in two column horizontal bars;

9 - Cluster type settings.


---

## Exocharts video guides

<https://help.exocharts.com/hc/en-us/articles/4408894734609-Exocharts-video-guides>

Exocharts video guides

Welcome to the Exocharts Desktop Pro video guide. This video series going to teach absolutely everything you need to know to get started with using Exocharts in your trading. We are going to teach you about the various chart types, TPO, market profile charts, footprint charts, and volume profiles. We're going to show you how you can integrate external platforms such as Trading View and Trading Light directly into this software and even how you can take trades from your exchange directly

in Exocharts.

1 - Getting started

In this video we wiil guide you how to start with Exocharts Desktop pro application. We will show how to create an account and get a premium subscription. You will get familiar with workspaces, templates, integrated tabs, and the windows system. We will explain how to navigate the application and set up yuor first charts. 

 

1.1 - Templates

This video complement the previous getting started video and explains how to manage the templates. We will explain how important the templates are and how to manage them: import, export, load options and etc. We're just going very briefly explain how to use the templates to manage your charts viewing setups

 

2 - Tools and Indicators

In this video, we will look at top toolbars where you have candle customization options available. You will learn to turn your chart from a simple candlestick view to a professional-grade order flow analysis. We will look inside the candles to analyze what is happening in the market and how market participants' behavior reflects on the candle information. We will be looking at the candles differently, which will help you to build different strategies for your trades. The second part explains built-in indicators: FPBS, TSize, DBars. OI, NL NS.

This video does not include the new indicator VWAP and Stacked Imbalances, added on 28 of May 2002, in the version 1.9.80 version release.

 

3. Built-in tools and TPO:

In this video, we are covering the left-hand toolbar. This is where you have all of your drawing tools, market profiles, volume profiles, markers, and additional candle information options. We're covering how you can add volume profiles onto the left and the right-hand side of your charts, including a depth of market profile. We will be showing you how you can get your markers and explaining how you can get your chart from looking like a standard candlestick chart into a tpo chart market profile.

 

4. DOM and Tape

In this video, we will be doing a deep dive into the depth of the market (DOM). The video is going to be split into three main sections. Part one will be just explaining to anyone who may

have never seen a dom before with all these constantly moving numbers the mechanics and the theory behind it, which will give you an excellent base understanding of  DOM. In part two, we will be looking at how you can get this set up itself. We're going through the various customization options you have available. In part three, we're going to be looking at why the DOM is necessary, we're going to explain why it is useful and how you can use it as part of your trading setup, and it can help you make better decisions.


---

## Basic concept

<https://help.exocharts.com/hc/en-us/articles/4408868779153-Basic-concept>

The REKT (Liquidations) Indicator shows where positions are liquidated. It allows you to see the price level of the liquidation, the volume that was liquidated, and whether it occurred either on the buy or sell side.

This indicator can be shown in 2 different ways:

1 - On your main chart within the format of bubbles

2 - Within the FPBS


---

## Side Toolbar settings

<https://help.exocharts.com/hc/en-us/articles/4408860932497-Side-Toolbar-settings>

Toolbar settings

 

Show REKT (Liquidations) - 

 

REKT Circle auto-size -

 

REKT size log scale -

 

Show volume and price -

 

Box behind text -

 

Short numbers -

 

REKT settings...


---

## Settings

<https://help.exocharts.com/hc/en-us/articles/4408860921233-Settings>

REKT settings...


---

## VA (Value area)

<https://help.exocharts.com/hc/en-us/articles/4408860205713-VA-Value-area>

VA (Value area)

The Left toolbar plug-ins can be accessible via the following icon on the left hand-side of your chart:

Show Value area - Enable this setting to allow you to see the Value Area of each candle on your current chart (works best with cluster types).

 

Show VA lines -  Enable this setting to display distinguishable white lines at the VAH & VAL of your charts candles to visually see clearer the inner VA and the outside VA.

 

Show Imbalances Boxes - Enable this setting to view the imbalances on your charts candles (optimum when a cluster type is enabled). 

 

VA scale by Lower method - Enable this to scale your chosen clusters by the lower bound of the VA (works when a cluster type is enabled).

 

VA setting- Select this link, which re-directs you to the VA,POC, Imbalance settings of your chart.


---

## Object tree settings

<https://help.exocharts.com/hc/en-us/articles/4408769885073-Object-tree-settings>

Object tree settings
Object tree menu settings are identical for all tools, but each tool has specific settings. This menu controls only the appearance of the tool.

1 - Hide/Show all: hides/shows all tools of this group;
2 - Toggle group: toggles group tools list;
3 - Settings: enters tool settings menu;
4 - Lock/Unlock: locks/unlocks tool location on the chart;
5 - Hide/Show: hides/shows tool location on the chart;  
6 - Delete: deletes tool from the chart.


---

## Main settings

<https://help.exocharts.com/hc/en-us/articles/4408306460689-Main-settings>

Main settings

!!!NL and NS settings are the same!!!

Net Longs (NL) and Net Shorts (NS) is an experimental indicator that estimates the amount of future contracts entering or leaving the market. It works only fast OI reporting exchanges (Bitmex, Bybit, Okex, Phemex). The calculation algorithm  is based on the price and Oi fluctuations:

Price UP, OI UP = New Longs                           Price Down, OI UP = New Shorts

Price Down, OI Down = Long Covering            Price UP, OI Down = Short Covering

1 - Histogram mode: display NL/NS in the cumulative, or histogram mode. In histogram mode, every candle starts from horizontal axis, candle height represents NL/NS value over the respective candle on the chart. All the candles placed on the horizontal axis, zero line. Candle direction represents positive, or negative delta. Non histogram mode, every candle drawn in respective to the previous values in cumulative mode, representing accumulated value by the candle position on the vertical axis;

2 - NL/NS type: work only in non histogram mode, defines accumulation period;

         Session - NL/NS value accumulated starting from the beginning of the present session;

         Visible range - NL/NS value accumulated starting from the visible range;

         Full data - NL/NS value accumulated starting from selected candle lookback period, from the chart candle period menu;

3 - Text type: displays text at the top, or bottom of the candle. If candle positive, text displayed on top of the candle, if candle negative, text displayed at the bottom of the candle;

         None - no of the text displayed;

         NL/NS Close - displays NL/NS candle close value;

        NL/NS Delta - displays NL/NS delta value, within the candle;

        NL/NS Delta % from OI - displays NL/NS delta form OI value in percentage, within the candle;

         ZigZag - under development;

4 - Full height: vertically distributes (fit to height) NL/NS candles;

5 - Short numbers: shortens numbers to thousands (T), millions (M), or billions (B);

6 - Fill sides: enables background color;

7 - Side fill opacity: changes background color opacity, mini - 1, max- 100;

8 - New longs/shorts color: changes color of the new Longs/Shorts;

9 - Longs exit color: changes color of the closed Longs/Shorts;

10 - Show price pushing side: the pushing side is calculated by algorithm, analyzing market activity and identifying markle pressure direction. Pushing sides displayed as vertical lines. Lines below the candle (default color blue) identifies bullish market, lines on top of the candle going up identifies bearish market.


---

## Main settings

<https://help.exocharts.com/hc/en-us/articles/4408306442513-Main-settings>

Main settings

Open interest indicator displays the total number of newly contributing contracts in the futures markets. OI indicates market liquidity. High OI refers to the high activity of the buyer and sellers, meaning that liquidity is higher and vice versa for low OI.

1 - Show visible range delta: under development; 

2 - Short numbers:  shortens numbers to thousands (T), millions (M), or billions (B);

3 - Text type: displays text at the top, or bottom of the candle. If candle positive, text displayed on top of the candle, if candle negative, text displayed at the bottom of the candle;

         None - no of the text displayed;

         OI Close - displays OI candle close value;

         OI Delta - displays OI delta value, within the candle;

         OI Delta % - displays OI delta value in percentage, within the candle;

         ZigZag - under development;

4 - OI Color Up: changes positive OI candle color;

5 - OI Color Down: changes negative OI candle color;

6 - Full height: under development.


---

## DBars main settings

<https://help.exocharts.com/hc/en-us/articles/4408306399889-DBars-main-settings>

DBars main settings

Delta bars (DBars) display differences between buy and sell volumes in a candle bar view mode. Green colored candles indicates more trades at the Ask price (buy volume), where red colored candles indicates more trades at the bid price (sell volume).  

1 - CVD / Histogram mode: display volume delta in the cumulative, or histogram mode. In histogram mode, every candle starts from horizontal axis, candle height represents Buy-Sell delta in respective candle. All the candles placed on the horizontal axis, zero line. Candle direction represents positive, or negative delta. In CVD mode every candle drawn in respective to the previous values in cumulative mode, representing accumulated value by the candle position on the vertical axis;

2 - CVD type: this value is important only in CVD and changes accumulated value calculation period;

         Session - accumulation period start form beginning of the session;

         Visible range - accumulation period start form visible range beginning on the left of the chart;

         Full data - accumulation calculation period starts from beginning of the candle period lookback settings;

3 - Short numbers: Shortens numbers to millions, on the vertical axis of the Delta bars;

4 - CVD full height: vertically distributes (fit to height) CVD from the lowest value at the bottom;

5 - Cumulative histogram: histogram mode Buy-Sell delta values accumulated;

6 - Fill sides: enables background color;

7 - Side fill opacity: changes background color opacity, mini - 1, max- 100;

8 - Delta positive/negative color: changes candle color, for the positive and negative values;

9 - Show Delta divergence: displays divergence of the delta (Buy-Sell) candle and chart (Open-Close) candle. In case of divergence delta candle background colored as vertical line in respective chart candle color.


---

## Main settings

<https://help.exocharts.com/hc/en-us/articles/4408306062225-Main-settings>

Main settings

 

In additional to chart, footprint bar provides aggregated information about: volume, delta, CVD (cumulated volume delta), POC (point of control), candle highs - lows, candle build time and trades count.

Main settings:

1 - Row Height: defines footprint bar row height, min - 8, max - 50. To change the value, press on the arrows beside the number box. Would recommend a height value of 20.

2 - Hide zeros: if checkbox selected, hides zero values, meaning cells that would have no value are, instead shown colour. 

3 - Legend on the left: if the checkbox checked, the the legend displayed on the left side of the footprint bar, if checkbox unchecked the legend will be displayed on the right side of the footprint bar. The legend, is the single column row, which displays the titles of the rows added to your FPBS.

4 - Border colour: changes footprint bar borders colour;

5 - Show title background: if checkbox selected footprint bar title background will be displayed and vice versa. It is a useful feature if your customized background and  the titles are the same, or similar color, to distinguish title.

6 - +Add row - adds new row to footprint bar. The options are the following: Volume, Delta, CVD, POC, H-L, Time and Trades.


---

## Profile mode settings

<https://help.exocharts.com/hc/en-us/articles/4408173367569-Profile-mode-settings>

Profile mode settings

1. Show CPL/CPR - Selecting this box shows the CPL on your current chart.

 

2. Profile period: 

         Day - Sources data from a period of a day

         Week -  Sources data form a period of a week

         Month -  Sources data from a period of a month 

         Live DOM (Depth of the market) - Displays live bid/ask limit orders.

 

3. Start counting back from:

         Developing - Data is sourced from the current periods (day/ week/ month)

         Previous -  Data is sourced from the previous periods (day/ week/ month)

 

4. Number of periods back - Alter the numerical value to adjust the amount of periods back the CPL's data should source.

 

Apply & Rebuild CPL/CPR - When adjustments have been made to the CPL settings, select to apply and reconfigure the CPL onto your current chart.

 

5. Profile bar type:

         Volume profile - Displays a volume profile as the CPL, showing the volume extracted at different price levels over a period.

         Delta profile - Displays a delta profile as the CPL, Showing the delta at different price levels over a period. 

         Bid-Ask profile - Displays a Bid-ask profile as the CPL, essentially divides the volume profile into 2 columns where one shows the amount of bids and the other asks at different prices over a period.

         Volume cluster - Displays a Volume Cluster as the CPL, showing  a column of clustered volume information over a period.

         Delta cluster - Displays  a Delta Cluster as the CPL , showing a column of delta over a period.

 

6. DOM bar type:

         DOM single - Displays a DOM as a single column of bids and asks, distinguishable by colour.

         DOM dual - Displays a DOM as a dual column with bids and asks.

         Dom cluster - Displays a DOM as a cluster.

 

7. Delta cluster shade mode:

         Volume based -  Strength of shading based on amount of volume at the given price level.

         Delta based - Strength of shading based on the amount of delta at the given price.

       

Volume profile color / gradient - Alters the colour gradient when using the volume profile bar type.

 

Volume profile Rotate gradient - Changes the colour gradient from left- right, to down-up instead.

 

Volume profile TIP gradient -  Alters the colour gradient to have more strength when there's more volume towards the end of the bar.

 

VP outside  VA, color / gradient - Select a colour for this area which colours outside the volume profile Value Area. Select box beside to select a colour, creating a gradient.

 

VP outside VA Rotate gradient - Rotates the colour gradient selected for outside the volume profile Value Area.

 

VP outside VA TIP gradient - Strengthens the gradient of the volume profile outside of the Value Area 

 

Delta profile -, color / gradient - Alters the colour gradient when using the delta profile bar type.

 

Delta profile +, color / gradient - Alters the colour gradient when using the delta profile bar type.

 

Delta profile Rotate gradient -Changes the colour gradient from left- right, to down-up instead.

 

Delta profile TIP gradient - Alters the colour gradient to have more strength when there's more delta, towards the end of the bar.

 

Bid-Ask profile, Bid color / gradient - Alters the colour gradient when using the bid-ask profile bar type, for the Bid colour. Commonly used colours for bids are blue and green.

 

Bid-Ask profile, Ask color / gradient - Alters the colour gradient when using the bid-ask profile bar type, for the Ask colour. Commonly used colours for ask are red and pink. 

 

Bid-Ask profile Rotate gradient -Changes the colour gradient from left- right, to down-up instead.

 

Bid-Ask profile TIP gradient - Alters the colour gradient to have more strength when there's more bids/asks towards the end of the bar.

 

Volume cluster color - Select to choose a base colour for your volume cluster

 

Volume cluster fade mode - Enabling this fades the selected base colour dependent on the selected text type.

 

Volume cluster tint steps - Altering this numerical value, provides a more defined gradient to your Volume Cluster.

 

Volume cluster tint stop % -  Maximum percentage the Volume cluster an get towards the selected base colour. 

 

Delta cluster color +/- - Select immediate box to change the base colour for areas with negative delta. Select the box beside to change the base colour for areas of price with positive delta.

 

Delta cluster fade mode - Enable to fade the clusters based on the base colour and whether negative or positive delta.

 

Delta cluster tint steps - Altering this numerical value, provides a more defined gradient to your delta cluster.

 

Delta cluster tint stop % - Maximum percentage the Volume cluster an get towards the selected base colour. 

 

DOM profile, Bid color / gradient -Select to alter the colour appearance for bid limit orders on the live DOM. Select a colour for the box beside to provide a gradient based on the amount of orders.

 

DOM profile, Ask color / gradient -Select to alter the colour appearance for ask limit orders on the live DOM. Select a colour for the box beside to provide a gradient based on the amount of orders.

 

DOM profile Rotate gradient - Changes the colour gradient from left- right, to down-up instead.

 

DOM profile TIP gradient - Alters the colour gradient to have more strength when there's more bids/asks towards the end of the bar.

 

 

Text type:

         Volume - Displays the volume at each price level.

         Delta - Displays the delta at each price level.

         Bid-Ask - Displays the amount of bid and asks at each price level.

         None - Displays no text.

 

DOM text type:

         Text single - Shows limit bids and asks on a single column of information. 

         Text dual - Shows limit bids and asks on two opposite-facing columns of information.

         None- Shows no statistical information on the orders.

 

Short numbers - Filters large numbers that take up lots of space to be rounded to a more whole quantity.

 

DOM short numbers - Filters large numbers that take up lots of space to be rounded to a more whole quantity on the live DOM.

 

DOM range (tick per size) - Allows you to change the ammount of agregated information at a wider/narrower range of price. Increasing the tick, increases the range of price sections. Vice versa.

 

Accumulate DOM - Accounts for past time information on the Live DOM.

 

Tick * (sync with chart) - Enabling this applies the same tick of the CPL to that of your chart.

 

Tick * (custom) - Enabling this allows you to alter the tick of the CPL, not dependant on current chart tick.


---

## Data Source settings

<https://help.exocharts.com/hc/en-us/articles/4408173352849-Data-Source-settings>

Data source settings (only non for-DOM mode)

 

Aggregated (market) orders -

 

Filter small trades -

 

Exclude trades <=(...) -

 

Filter large trades - 

 

Exclude large trades >=(...) -

 

Apply & Rebuild CPL/CPR -


---

## Session settings

<https://help.exocharts.com/hc/en-us/articles/4408166434065-Session-settings>

Session settings (Only for non-DOM mode)

The CPL/CPR session settings gains you access to data during specific times within the 24hrs of a day. This in turn provides your CPL/CPR with information for example, from only when the London Stock Exchange  (commonly known as LSE) is open and running. This can be utilised, to suit your trading preferences to enhance the information of your CPR/CPL.

Use chart Session - Select this box, for your CPL/CPR to use the current chart's session settings based on the selected exchange pair. 

 

CPL/CPR session:

Note- The following hours mentioned are based off from UTC+00 time

         

Crypto - CPL/CPR information calculated based on a 24hr period.

         

Tok.Lon.NY. - CPL/CPR information calculated through the Tokyo, London and New York                         merged sessions.

             Tokyo- 00:00-08:00     London- 08:00-14:30     New York- 14:30-00:00

 

London LSE- CPL/CPR information calculated based on the London Stock Exchange (07:00-15:30).

       

 CME USA- CPL/CPR information calculated based on the Chicago Mercantile Exchange GLOBEX. 

                                 CME- 13:30-20:00     GLOBEX- 20:00-05:00

       

 NASDAQ USA- CPL/CPR information calculated based on the NASDAQ USA session (13:30-20:00).

     

   Honk Kong HKEX- CPL/CPR information calculated based on the Hong Kong Exchanges session (02:00-08:00).

     

    Tokyo TSE- CPL/CPR information calculated based on the Tokyo Stock Exchange session (00:00-06:00).

       

  Vilnius LT- CPL/CPR information calculated based on the NASDAQ Vilnius session (07:00-13:00).

       

  Default UTC- CPL/CPR information calculated based on the Default UTC session (24hrs) .

 

Manage sessions - Selecting this provides you access to your session data as well as allowing you to add sessions of your own.

 

Apply & Rebuild CPL/CPR - Once changes have been made to the current Session settings, by selecting to Apply and rebuild your CPL/CPR all adjustments will be saved on to your current CPL/CPR.


---

## VA (Value area), POC (Point of control) settings

<https://help.exocharts.com/hc/en-us/articles/4408173345169-VA-Value-area-POC-Point-of-control-settings>

VA, POC (only for non-DOM mode)

 The CPL/CPR Value Area settings allow you to customise the description of the Value Area and change the interfaces calculations.

 

Show POC - Highlights the POC of your current CPL/CPR, where price has the most volume within your CPL/CPR's profile period. Select the box beside to alter the colour appearance of the POC.

 

Use Raw POC for CPL/CPR- Enable this to show the POC of an area based on a 1 tick profile on your CPL/CPR.

 

Show VA - Enabling this highlights the Value Area of the CPL/CPR by excluding the outside VA in a darkened shade.

 

VA line - Enabling this box extends a line outwards from your CPL/CPR's VAH &VAL, making the VA more distinctive to the eye. Select the box beside, to change the pre-set colour of the VA line.

 

Outside VA opacity % - Adjusting the integer of this box, alters the opacity of the area outside the highlighted VA. 

 

VA % - Alter the integer of this box allows you to increase/reduce the size of the CPL/CPR's Value Area.


---

## Settings, settings

<https://help.exocharts.com/hc/en-us/articles/4408166422929-Settings-settings>

Settings:

Show OHLC candle - Enable this to allow you to view your current CPL/CPR profile in candle form displaying the Open, High, Low & Close of the candle. The OHLC corresponds to the profile period set on your CPL/CPR ( to alter these settings please visit the Profile Mode settings).

 

OHCL candle type:

         Colour Candle - Colour candle  displays a candle based on whether price of an asset has increased (green) or decreased (red). This candle shows the OHLC of your CPL/CPR. 

 

         Colour Box - Colour box is identical to the colour candle except for not displaying the wicks/ shadows of the candle, hence being a box. This candle type shows the Open and Close of the CPL/CPR.

 

         Bordered Candle - Bordered Candle type, displays the OHLC of the CPL/CPR yet also highlights the area between the Open and Close, as well as surrounding the entire candle in a white coloured bordered, making it visually easier to view.

 

         Flat Candle - The Flat candle type displays a candle identical to the bordered candle yet does not have a border surrounding the candle, instead showing just the colour of the candle as its outline. 

 

         OHLC - The OHLC candle type hides neatly behind the CPL/CPR as a narrow candle solely to show you the OHLC of the CPL/CPR. Colour based on an increase or decrease in price is also applied. 

 

          OC- The OC similarly to the OHCL hides neatly behind the CPL/CPR , however showing only the Open and Close of the CPL/CPR. Colour based on an increase or decrease in price is also applied. 

 

         HL - The HL candle type hides neatly behind the CPL/CPR , and highlights the entire area between the High and Low of your CPL/CPR.

 

         Embed - The embed candle type works identically to that of the OC candle type however, instead of hiding neatly behind the CPL/CPR, is embedded into the CPL/CPR profile itself. 

 

         Exo Candle - The Exo Candle type works similarly to the colour candle type showing the OHLC of the CPL/CPR, but instead uses a traffic light colour gradient across the candle (green>amber>red).

 

Show info - Selecting this box allows you access to your CPL/CPR information on your current charts screen, in an allocated box. Information provided includes the following of your CPL/CPR: Session, Days, Tick size, Total Volume, overall Delta & Range .

 

Show edge line - Enable this box to display a vertical line across your chart to segregate the CPL/CPR from the remainder of the chart. This is displayed in a dashed grey line. 

 

Background colour - At the moment this setting is unchangeable.

 

Flip side - Enable this box to flip over the CPL/CPR so that its facing direction is opposite to beforehand.

 

Indicator width - Adjust these settings to alter the width of the CPL/CPR on your current chart.


---

## Marker settings

<https://help.exocharts.com/hc/en-us/articles/4408172643729-Marker-settings>

Marker settings:
Auto-marker settings can be accessible via:

-Right click on your charts screen

- Select chart settings

- Head to sub-heading category labelled "Auto-Markers"

1. Enable Auto-Markers - Enabling the "Enable Auto-Markers settings" will display your pre-selected markers on your charts screen.

 

2. Bring markers on top - Enabling this setting means that your markers are pinned on top of your charts screen. This is so that you are easily able to view the markers on your screen and its labels. If this setting is not enabled, then the markers will be shown behind the CPL/CPR if on your chart.


---

## Data source settings

<https://help.exocharts.com/hc/en-us/articles/4408067437841-Data-source-settings>

Data Source settings:

Data Source settings can be found via the following: 

> Right-click on your charts screen.

> Select Chart settings.

>Exo desktop automatically locates you to Data Source settings.

The following image previews the available options to the user when all of data source settings are enabled:

 

1. Aggregated (market) orders -

Enable this setting in order to change the original limit order data source, to instead source only market orders. Applying this, also alters the values that your indicators what typically have.

2. Filter small trades - 

Enable the "filter small trades" setting to filter out trades of a chosen size and under. In return, its appearance would either be either excluded entirely or given as a zero value. 

Altering the numerical value of the box underneath, evidently changes the order values to exclude from the chart.

3. Exclude trades <=(...) -

Altering the numerical value of this box , evidently changes the order values to exclude from the chart of the selected number and below. 

4. Filter large trades <=(...) - 

Enabling this setting allows you to remove larger trade values of a chosen size and above from your chart. In return its appearance would either be either excluded entirely or given as a zero value. 

5. Exclude trades <=(...) -

Altering the numerical value of this box , evidently changes the order values to exclude from the chart of the selected number and above. 

6. Build OHLC candles regardless of filter -

Enabling this setting allows the system to create regular candles without the distortion that would be created from the enabled filters. 

7. Normalize rotation candles -

This setting applies to only non-timed based candle rotations. Normalisation essentially applies a variable of time to each candles rotation in order to prevent a noisy chart screen.

8. Normalize: number of seconds - 

Alter the numerical value of this box to non-time based charts, to manifest a value of seconds before each new candle rotation occurs. 

9. Time candles Open with previous Close -

 Enable the "Time candles Open with previous Close" setting to ensure that with each candle close, a new candle is printed on your charts screen. This is most beneficial to the user when using assets that have thin markets. 

10. Use Synthetic Volume - 

Enable to use synthetic volume with certain Crypto future markets where they are used as synthetic assets that replicate another underlying asset. 

11. Synthetic volume mode - "Volume*Price" / "Volume/Price" - 

 Volume * Price synthetic volume mode bases the the BTC against the Tether contract (USDT). This is used for linear contracts. 

Volume / Price bases the USD against BTC. This is used for inverse contracts. 

12. Rebuild Chart - 

Select this option once any changes have been made to the Data Source settings to rebuild your chart based on your changes.


---

## Candle mode setup

<https://help.exocharts.com/hc/en-us/articles/4406165609617-Candle-mode-setup>

Candle mode setup

In Exocharts, besides the traditional Candlesticks representation,  additional detailed information is embedded, according to chosen candlestick:

 

1 - None: no candle frames displayed;

2 - Color Candle: candle borders, Open/Close and High/Low levels shown; 

3 - Color Box: candle borders and Open/Close levels displayed without High/Low (OC) levels;

4 - Bordered Candle: color-filled candle Open/Close area shown with separated border and High/Low levels;

5 - Flat Candle: candle Open/Close area filled with color without separated borders and High/Low levels;

6 - Mono Candle: monochromic candle Open/Close borders displayed with High/Low levels; 

7 - Mono Box: monochromic candle Open/Close borders showed without High/Low levels; 

8 - OHCL: candle bar Open/Close showed with High/Low levels; 

9 - OC: candle bar Open/Close displayed without High/Low levels; 

10 - HL: candle bar High/Low levels displayed; 

11 - Embed: embedded candle bar Open/Close displayed without High/Low levels; 

12 - Exo Candle: Exocharts exclusive color set of Color Candle with High/Low levels;

13 - Settings: additional candle settings.

 

To find more information about the traditional candlesticks concept, follow the link below: https://www.investopedia.com/terms/c/candlestick.asp.


---

## Preface

<https://help.exocharts.com/hc/en-us/articles/4406161671697-Preface>

Preface

Take Your Crypto Trading to the Next Level with Exocharts

Crypto trading is a zero-sum game meaning that, for every trade, there will be a winner and a loser. However, to be a successful trader, you need to win more than you lose, and the key to winning is information.

The more information you have (and the more patience), the better a trader you will be because you can make far more informed decisions. However, it can be challenging and expensive to gain access to the data you need.

It’s more of a problem, if you’re  struggling to look for a solution that will allow you to take advantage of that data to better suit your trading strategies.

This is where Exocharts comes in, as it offers vast quantities of precise and accurate information drawn from the top exchanges, such as BitMEX, Bybit, Okex, FTX, and Binance Futures.

More importantly, Exocharts allows you to customize the visuals of that data in a multitude of ways. So instead of being stuck with the simple candlestick chart that only shows you price information based on the timeframe of your choice - Exocharts offers much more. It truly is a top-notch, professional-grade software designed for serious cryptocurrency traders.

Exocharts gives you footprint charts, meaning that you gain access to far more information than a traditional candlestick chart. For example, you see the opening, high, low, and closing prices with a typical candlestick chart for a specific timeframe. Whereas for footprint charts, further information is given to you, which can be personalised to suit your personal trading preferences.

However, while that is important information, you’re only really seeing the tip of the iceberg with a traditional candlestick chart. Without knowing things like trading volume or the Delta (the difference between buys and sells at each price), it’s difficult to determine if your assumption of a reversal, for example, holds any weight, useful for gaining an advantage over your competitors.

Essentially, Exocharts provides serious traders with essential statistics, which can become accustomed to suit your unique trading style, allowing yourself an advantage unparalleled to the remainder of the market.

You’ll know when to close your losses quicker and maximise your returns. In other words, you’ll also maximize your gains because you’ll have the information you need to keep your winning trades open longer. As a trader, your job isn’t just to win but also to reduce the losses you incur so that you make a profit at the end of the day.

Some examples of the information you can access thanks to Exocharts includes :

-
Long and short open interest

-
The volume of all market orders

-
Buyer and seller sentiment

-
Liquidation information [rekt]

-
Delta

-
Trade sizes

-
Volume of limit orders entering the market

- Depth of market [DOM]

Besides all this great information, you can also tailor your charts to your particular trading style, allowing you to see the information you need at a glance on your chart—no need to switch between software or try to dig up data from unreliable and anonymous sources. With Exocharts, you have everything you could need to make far more informed decisions to take your trading to the next level.


---

## TPO & Quick access menu

<https://help.exocharts.com/hc/en-us/articles/360018446398-TPO-Quick-access-menu>

TPO & Quick access menu

 

TPO (Time, Price, Opportunity) - displays price distribution over the selected period as profile, known as Market Profile. The TPO highlights levels where the price has spent the most time. However, it is similar to the volume profile often used in conjunction with the volume profile to identify support and resistance areas.

In Exocharts TPO chart is available as a versatile, flexible, and easy setup tool. There are two levels of settings quick access and complete settings. Quick access setting available from the left toolbar from the drop-down menu. Full settings are accessible from the drop-down menu or via the main settings menu from the TPO tab. The quick access menu appears by pressing the arrow beside the left of the TPO.

* Quick access menu

1 - Enable TPO: on/off TPO profile. The same function works by pressing on TPO from the left bar menu;

2 - TPO Mono Color: changes TPO color scheme to mono colors. By default value area is colored in gray, and the outside value area is colored in blue colors;

3 - TPO HeatMap: changes TPO color scheme to HeatMap colors. HeatMap techniques display magnitude by changing color; 

4 - TPO Candle UP/Down: changes TPO color scheme to candle up/down scheme. If the bar  value is positive (open price higher than close), letter bar colored in green, if bar value is negative (open price lower than close) letter bar colored in red;

5 - TPO Delta Per Price:  changes TPO color scheme to delta price colors. If the price delta is positive, the appropriate letter bar is colored in blue color. If the price delta is negative, the appropriate letter bar is colored in red color;

6 - Use Chart Cluster Mode: changes view and color scheme as selected in the main chart cluster mode. It will apply the last setup of your main chart. By changing the cluster mode type, changes immediately affect the TPO and the main chart;

7 - Expand cluster: expands clusters horizontally by the timeline. Cluster size depends on the selected candle period;

8 - Expand text: expands TPO letters horizontally by the timetable. The time frame depends on the chosen candle period;

9 - Show TPO Letters: on/off TPO letters view;

10 - Add cluster fading: on/off cluster color fading effect. The fading impact spreads to lighter and darker shades from the present color;

11 - Initial balance: on/off the embedded candle of the first 30minutes trades of the TPO profile;

12 - Volume profile:  on/off volume profile view;

13 -  Sell Tail: on/off sell tail area view on the chart.  The selling tail is a series of single tail letters at the top of the profile;

14 -  Buy Tail: on/off buy tail area view on the chart.  The buying tail is a series of single tail letters at the bottom of the profile;

15 - Single prints: on/off single print area view on the chart. A single print is when a single TPO letter is printed on a particular price level;

16 - POC ray: extends POC line to the right edge of the profile;

17 - Reset all merges: Resets all the merged TPO profiles to the sessions. By default, the TPO profiles are built for each session and the session could be merged into one profile;

18 - TPO  settings... - access to the TPO complete settings.


---

## Web platform Roadmap

<https://help.exocharts.com/hc/en-us/articles/360018268777-Web-platform-Roadmap>

Web version is not scheduled for any major changes. By most part it will stay as it is until our focus is completely dedicated to desktop releases. We want to make it like a companion to major trading platforms rather than heavy weight analysis tool. Mobile, Tablet friendly lightweight UI with snappy loading times and almost zero configuration at start.

 

-

Bug fixing and maintenance

-

Port performance improvements from desktop pro.

-

Reduce number of accessible periods, to make overall experience lighter

-

Add more data for free user plans

-

Disable active devices and charts limitations for premium users. Ordeflow FTW.

-

Re-shape web version more of a platform for quick markets overview rather than intense trading.

-

Add web enabled aggregation tools.

-

Mobile adoption. Make it accessible on every handheld.

-

Server migration to stronger data-center


---

## Exocharts Pro (desktop) roadmap for 2021+

<https://help.exocharts.com/hc/en-us/articles/360018394058-Exocharts-Pro-desktop-roadmap-for-2021>

-

PHASE 1 MVP Release. Free Trial version accessible to web premium users only. Making core stable

-

PHASE 2 Adding exchanges: Phemex, Bybit, Binance, FTX, Coinbase Pro, Okex, Deribit, Kraken, Bitstamp

-

PHASE 3 DOM, Tape, Market statistics, Aggr Tape, Aggr DOM

-

PHASE 4 Premium version roll out. Free Trial version accessible to everybody.

-

PHASE 5 Indicators, Classic collection, Iceberg, VWAP, TWAP, Linear regression, Zig-Zag, Trade search, Harpoon (whale hunter)

-

PHASE 6 Drawing tools. MVP Set 1. PnL, Fibonacci, Lines, Areas, Shapes, Dynamic profile, Dynamic vWAP

-

PHASE 7 Additional tools and widgets. Timeline, Funding rails, Trade statistics, Correlations, Aggr market view

-

PHASE 8 Trading tools, Advanced trading execution, PnL calculation, Stage 1 selected exchanges.

-

PHASE 9 Heatmaps, Trading tools Stage 2 all supported exchanges.

-

PHASE 10 Advanced trading performance statistics.

-

PHASE Additional indicators MVP Set 2. Drawing tools Stage 2.

-

PHASE 11 Backtesting, API data delivery, automated trading, strategy execution.

-

PHASE 12 CME, Commex CBOT, Rithmic, dxFeed integration.

-

PHASE 13 To Be revealed later.

-

PHASE 14 To Be revealed also a bit later.

-

PHASE 15 To be revealed much later. Thanks for looking here

-

PHASE 16 To be revealed very much later. You must be some hardcore Exocharts fan trader if you still reading this, welcome to the club.

-

PHASE 17 To be revealed infinitely later, let's keep going.

-

PHASE 18 To be revealed eons ahead, when bitcoin reach 500k, buy ze dips yikes.


---

## Rotational Candle Concepts

<https://help.exocharts.com/hc/en-us/articles/360018265817-Rotational-Candle-Concepts>

Rotational Candle Concepts

The rotation periods provided with Exocharts can be collected into 3 main groups:

- Time-based rotation charts – second, minute, hour, day, week, month.

- Range-based rotation charts – Trend-Reverse, Point and Figure, Range, RangeY

- Quantity-based rotation charts – Volume, Delta, Trade Size

 

The following articles will deal with each of these in more detail.


---

## Home & Charts Window Overview | Part II

<https://help.exocharts.com/hc/en-us/articles/42926198547217-Home-Charts-Window-Overview-Part-II>

Description:
This guide continues the Home and Charts Window overview by focusing on instrument selection, chart toolbar controls, time and period configuration, and core chart-level settings in the Exocharts Desktop platform.

Overview
In this part, we move from general navigation into the practical chart workflow in Exocharts. You will learn how to select instruments, manage favorites, configure chart timeframes and lookback periods, and understand the main chart toolbar elements.
Key Features

- Instrument selection for Crypto, Futures, Stocks, and ETFs

- Favorites system per asset category

- Chart timeframe, period, and lookback configuration

- Chart type selection (time, range, volume, delta)

- Access to chart settings, TPO, and indicators

Step-by-Step Guide
1. Opening the Chart Window
From the Home screen:

- Click Chart.

-
You are presented with two panels:

- Templates (left)

- Select Instrument (right)

Templates are covered later. This section focuses on instrument selection and chart setup.
2. Selecting an Instrument
Click Select Instrument to open the symbol selector.
Available categories:

- Crypto

- Futures

- Stocks

- ETFs

Each category is independent and maintains its own favorites list.
3. Connections and Data Feeds
To access Futures, Stocks, and ETFs:

- Open the Connections tab.

- Log in using your data feed credentials.

- After logging in, click Download Instruments to load available symbols.

Crypto exchanges such as Bybit and BitMEX appear in the list. Trading functionality may be added in future versions.
4. Using Favorites
Each category has its own favorites:

- Click the Star icon next to a symbol to add it to favorites.

- Access favorites via the Favorites tab within that category.

- Favorites are not shared across Crypto, Futures, Stocks, or ETFs.

This allows faster access to commonly used instruments.
5. Searching for Symbols
At the top of the symbol selector:

- Use the Search field to filter symbols.

- Results highlight matches across multiple exchanges.

- Symbols remain selectable directly from the search results.

6. Loading a Chart
To load a chart:

- Select an exchange (e.g., Bybit).

- Choose a symbol (e.g., BTCUSD).

- The chart loads immediately using default settings.

7. Left Chart Toolbar
On the left side of the chart:

- Drawing Tools – Lines, objects, annotations.

- Object Tree – Manage drawn elements.

- Templates – Apply or save chart templates.

- Symbol Selector – Reopen instrument selection.

These tools are covered in detail in dedicated guides.
8. Timeframe, Period, and Lookback
At the top of the chart, open the Time / Period Selector.
Lookback
Defines how much historical data is loaded:

- Examples: 3 Days, 1 Week, 1 Month, 1 Year

- Custom values can be entered.

Chart Type
Select how data is constructed:

- Time-based (Minute, Hour, Day, Week)

- Range charts

- Volume charts

- Delta charts

Period
Defines aggregation:

- Example: 5-minute, 6-week, 14-day

- When changing lookback, reselect the period to apply the update.

9. Tick Size
The Tick Size setting controls price aggregation:

- Higher volatility instruments typically require larger tick sizes.

- Tick size configuration is covered in a dedicated guide.

10. Chart Settings
Open Chart Settings to configure:

- Cluster Mode

- Text Type

- Candle Mode

-
TPO

- Enable TPO

- Adjust TPO text size

-
Indicators

- Footprint

- Volume Bars

- Trade Size

- Delta Bars

- Open Interest

- VWAP

- Stacked Imbalances

Each indicator and mode is explained in later sections.
11. Right-Side Chart Controls
On the right side of the chart toolbar:

- Hide Menu – Hides toolbars to maximize screen space.

- Copy Image to Clipboard – Copies the current chart image for sharing.

- Chart images can be pasted into platforms such as Discord, Twitter, or TradingView.

12. Top Menu Recap
The top menu includes:

-
File

- Recenter all windows (Ctrl + P)

- Logout

- Quit

-
Settings

- Enable Global Cursor

- Use Borderless Windows

- Auto-load background charts

- Always on Top

-
Manage

- Connection Manager

- Shortcut Manager

- Session Manager

-
Data

- Access Exocharts log files for support

-
Help

- Documentation

- Account and data feed links

- Bug reporting

-
Workspaces

- Manage and switch workspace layouts

Important Notes / Pro Tips
!NOTE
Lookback changes require reselecting the chart period to apply correctly.
!NOTE
Favorites are stored separately for each asset category.
!NOTE
Use Hide Menu when analyzing price action to maximize chart visibility.


---

## Terms of Service

<https://help.exocharts.com/hc/en-us/articles/42904028232337-Terms-of-Service>

Terms of Service

This Risk Notice is made available by UAB Reaktyvinės idėjos trading as ‘Exocharts’ ("we", "us", "ours"). Please read this disclaimer carefully before using the Exocharts platform.
Exocharts is a software as a service, cryptographic assets (“crypto”) charting and analytics platform (the “Platform”) that runs on Desktop and Web, the Desktop Platform also provides users with charting and analytics tools utilising the dxFeed for the Chicago Mercantile Exchange (CME). The Exocharts software provides order flow analysis tools for traders and also enables users, through the use of APIs, to connect their personal crypto wallets to their Exocharts user accounts, in order to effect crypto transactions on third party exchanges directly from the Platform.
To the extent we have contributed code or documentation in relation to the Platform, the foregoing are made available "AS IS" and you use them at your own risk, without warranty from us of any kind. We are not responsible for any losses, claims or damages arising from or associated with your use, inability to use, or your interaction with other users of, the Platform including any direct, indirect, incidental, special, exemplary, punitive or consequential damages, or loss of profits, crypto, tokens, or anything else of value, save where any such liability cannot be limited or excluded by law.
Please consider the following risk factors (many of which are specific and inherent to distributed ledger technology and crypto) before accessing or otherwise using the Platform (whether through our site and services or otherwise) as the value of crypto as well as your ability to access and transfer crypto could be materially and adversely affected if any of these risk factors materialise. As a result, when you access and/or use the Platform, you expose yourself to potential losses.
Please note this Risk Notice is not exhaustive. Before using the Platform, you should review the relevant documentation to make sure you understand how the Platform works, and you should carry out further research (and seek professional advice) to carefully determine whether using the Platform is suitable for your particular circumstances and risk tolerance.

- RISK ASSOCIATED WITH PROTOCOLS: Crypto is recorded on distributed ledgers (typically shared across networks of users) which are governed by, subject to, and distinguished on the basis of certain set of rules known as protocols. When you use the Platform, including Platform APIs to connect to third party crypto exchanges and wallets, you are exposed to the following risks: (i) Malfunction, breakdown and/or abandonment of protocols - Any malfunction, breakdown, and/or abandonment of the protocols (and of any underpinning consensus mechanism) on which the crypto is based could severely affect the price of the crypto as well as your ability to dispose of the crypto (particularly where the protocol relies on substantial participation and wide networks to operate properly); (ii) Mining attacks - Some protocols integrate consensus-based mechanisms for the validation of transfers. Consensus protocols are susceptible to attacks at the stage of validation, where transactions are approved by the network. This may affect the accuracy of transactions occurring on the protocol, and result in crypto being misappropriated (for example, through what is typically referred to as double spending attacks); and (iii) Hacking and security weaknesses - Crypto may be subject to expropriation and/or theft. Bad actors (such as hackers) may attempt to interfere with protocols or crypto in a variety of ways, including, but not limited to, malware attacks, denial of service attacks, consensus-based attacks, sybil attacks, smurfing and spoofing. Furthermore, some protocols are based on open-source software and, as a result, are subject to the risk of weaknesses being introduced to the protocols (either willingly or accidentally) at the development stage. Any such weakness may be exploited by bad actors for the purposes of misappropriating crypto, or otherwise affect the functionality of the protocol and your ability to retain control of crypto.

- LACK OF PROTECTION: Our Platform is not regulated and doesn’t protect you from losses incurred if something goes wrong. By way of example, if you are a UK user it is not covered for protection under the UK regulatory regime; in other words it isn’t recognised as something that the Financial Services Compensation Scheme (FSCS) can protect. The UK Financial Ombudsman Service (FOS) will also not be able to assist you either in relation to any losses that might occur should something go wrong.

- PRICE VOLATILITY: Your use of the Platform involves various risks, including, but not limited to, losses to the fluctuation of the prices of financial instruments, securities and/or crypto, due to the rapid shifts in supply and demand resulting from events including but not limited to: (a) good or bad publicity, (b) changes in the financial technology industry, (c) technological advancement, (d) market trends, (e) general economic and/or political conditions, (f) degree of adoption, (g) degree of institutional support, (h) regulatory measures, (i) degree of government support, (I) market dynamics, (m) trading activities, (n) hacking, and (o) events affecting large service providers, including exchanges. As a result of price volatility, financial instruments, securities and/or crypto may lose some or all value.

- SECURITY: Crypto is stored (or recorded against) cryptographic wallets ("Wallets"). A private key (for example, a passphrase) is usually necessary to access, control and/or dispose of tokens that are stored in your Wallet. Note that we do not hold copies of your private key(s), and you are solely responsible for implementing all reasonable and appropriate measures for securing access to your private key(s) and Wallet. Losing access to the private key(s) associated with your Wallet may result in the permanent loss of your ability to access and dispose of crypto.

- THIRD PARTIES: We have no control over the provision or your use of third-party products and services to interact with the Platform. You are responsible for undertaking your own diligence on those services to understand the associated fees and risks.

Exocharts utilises APIs to enable users to connect to their accounts with third party crypto wallets and exchanges. By using the Platform APIs to connect to third party crypto exchanges and wallets, you acknowledge that its use is at your own risk. Exocharts makes no warranties, express or implied, regarding the API's functionality, reliability, or suitability for any particular purpose. You are responsible for understanding and agreeing to third party crypto exchange and/or wallet terms of service, which include risk factors and disclaimers. Exocharts does not control the operations of any third-party crypto exchange or wallet, and is not liable for any issues arising from their use. We are not responsible for any damages, including direct, indirect, incidental, or consequential damages, resulting from the use of the Platform APIs. You are responsible for ensuring that your use of the Platform APIs complies with all applicable laws and regulations, as well as the API's terms and conditions. You are also responsible for implementing and maintaining your own security measures to protect against potential security risks, including data breaches, unauthorized access, and API misuse. Please review the terms of service for third party crypto exchanges and wallets carefully before using the Platform APIs. Exocharts solely provides access to third party crypto exchange and wallet functionalities through the use of APIs and is not a financial advisor or broker.

- CHANGES IN THE LEGAL AND REGULATORY FRAMEWORK APPLICABLE TO DISTRIBUTED LEDGER TECHNOLOGY: The legal and/or regulatory framework surrounding crypto and distributed ledger technology is uncertain, not harmonised, and unsettled in many jurisdictions. It is difficult to predict what framework will become applicable to distributed ledger technology and crypto (whether generally or in relation to specific types of cryptoassets such as, for example, stablecoins) in the near future and how the implementation of dedicated legal and/or regulatory frameworks will affect the price, legality, or utility of crypto. A newly introduced legal and regulatory framework may interfere with or otherwise limit your ability to access and use the Platform, which in turn may result in a financial loss.

- TAXATION: The tax characterisation of crypto is complex and largely uncertain. The uncertainty in the tax treatment of crypto may expose you to unforeseen future tax consequences associated with the use of the Platform (particularly when Platform APIs are utilised to direct you to the functionalities provided by third part crypto exchanges and wallets). You should seek tax advice to understand what tax obligations apply to you when using cryptographic assets in connection with the Platform. Failure to comply with your tax obligations could amount to a criminal offence.

- INVESTMENT AND TRADING: Trading on crypto markets is often accompanied by a high level of risk. Our product is software that gives an opportunity to get additional data for market analysis. You, in turn, use the data at your own discretion. Any information provided on this Platform is for informative purposes only and not to be construed as a recommendation for trading operations. None of the content, visualizations, or analytics provided on the Exocharts web or desktop platform constitutes investment advice, legal, tax, or accounting guidance, or any other form of professional recommendation. Users operate Exocharts solely at their own risk, discretion, and responsibility. You acknowledge that we have no obligation to monitor, guide, or influence your decisions in any way.

You should be aware that connecting to and using third party electronic trading systems involves substantial risk. System failures may prevent order entry, execution, or modification. You may experience delays, security vulnerabilities, transmission errors, and loss of order priority. Exocharts is not responsible for any such issues.
Decisions to buy, sell, hold or trade in financial instruments, securities and/or crypto involve risk and are best made based on the advice of qualified professionals. Any trading in crypto or other investments involves a risk of substantial losses. The practice of "Day Trading" involves particularly high risks and can cause you to lose substantial sums of money. Before undertaking any trading program, you should consult a qualified financial professional. Please consider carefully whether such trading is suitable for you in light of your financial condition and ability to bear financial risks. Under no circumstances shall we be liable for any loss or damage you or anyone else incurs as a result of any trading or investment activity that you or anyone else engages in based on any information or material you receive through our services.
- DATA AND PRIVACY: Exocharts sometimes collects your personal data to [operate effectively and provide you with the best experience possible . We may collect information through the Exocharts.com website, Platform APIs, or through your interaction with our products. We use this data to provide you with the services you need and to continually work to improve our products. We have implemented appropriate technical and organisational cyber security measures to protect your personal data and we have developed and implemented a Privacy Policy to explain how we collect, use, transfer, disclose, and store your information. You may opt out of the collection of certain personal information by Exocharts and you have rights, pursuant to data protection laws, to be informed about how your personal data is being processed, who the data controller is, the purpose(s) and the legal basis for all of this. You additionally have rights to request access to it, to request that we rectify errors, to request erasure (the right to be forgotten) or to request restrictions in processing or to object to it being processed in a certain way. You can also request that your personal data be transferred to another data controller. We will endeavour to respond to requests within one calendar month of the receipt of the request but may, where circumstances require, seek an extension. To request correction, opt out, or learn more about our personal information policies and your rights, please contact us at info@Exocharts.com.

Where the use of Platform APIs transfers you to third party sites, please be aware that Exocharts is not responsible for the privacy practices of other such sites. As a result, we encourage you to be aware when you leave our site and to read the privacy statements of each and every website that collects personally identifiable information. Our privacy policy, as it relates to the Exocharts.com website, applies solely to information collected by this website.


---

## Sessions (TPO & Candles)

<https://help.exocharts.com/hc/en-us/articles/19451727469457-Sessions-TPO-Candles>

Sessions (TPO & Candles)

a thread 🧵 pic.twitter.com/KRxpNysHci

— Luckshury (@Luckshuryy) September 18, 2023


---

## StDev settings

<https://help.exocharts.com/hc/en-us/articles/5821609003025-StDev-settings>

1.- Show StDev 1/ Fill: By selecting this box, the StDev 1 bands are shown. Select the box beside it to fill this area with colour, enabling you to see the area clearer.

 

2.- Show StDev 2/ Fill: By selecting this box, the StDev 2 bands are shown. Select the box beside it to fill this area with colour, enabling you to see the area clearer.

 

3.-Show StDev 3/ Fill: By selecting this box, the StDev 3 bands are shown. Select the box beside it to fill this area with colour, enabling you to see the area clearer.

 

4.- StDev 1 colour Up/Down:  Left box associated to the colour of the upper 50% of the StDev 1 band. Right box associated to the colour of the lower 50% of the StDev1 band.

 

5.- StDev 2 colour Up/Down:  Left box associated to the colour of the upper 50% of the StDev 2 band. Right box associated to the colour of the lower 50% of the StDev2 band.

 

6.- StDev 3 colour Up/Down:  Left box associated to the colour of the upper 50% of the StDev 3 band. Right box associated to the colour of the lower 50% of the StDev3 band.

 

7.- Reduce fill opacity: When StDev bands are selected to be filled, this setting allows you to adjust the opacity of the filled bands. Higher numbers increase the filled bands opacity.

 

8.- StDev dash custom/ defined: When selected, the StDev exterior bands appear as an exo csutom dashed line. Number box appears beside it allowing you to alter the size of the dashes. 

StDev dash defined, refers to the box beside the custom box with a line set as default. Click on the area to uncover a multitude of StDev appearances.

 

9.- StDev line width: adjusts the line width of your StDev lines ( adjusts for all StDev's enabled).

 

10.- StDev 1 multiplier: multiplies the amount of deviation from the original preset of 1 from the VWAP.

 

11.- StDev 2 multiplier: multiplies the amount of deviation from the original preset of 1 from the VWAP.

 

12.-  StDev 3 multiplier: multiplies the amount of deviation from the original preset of 1 from the VWAP.

 

13.- Reset default: resets any adjusted settings to the standard default.


---

## Desktop release notes

<https://help.exocharts.com/hc/en-us/articles/5760224909201-Desktop-release-notes>

Release notes:
Version 3.7.0 — 06/04/2026
New features

* Added Rithmic WebSocket connection.
* Added Rithmic C++ `R|API+` connection.
* Added Rithmic `R|Trader` connection support.
* Rithmic trading is disabled while the conformance and provisioning process is in progress.
* Rithmic does not support reconstructed market orders.
More info:
Why-Rithmic-Connection-Does-Not-Support-Market-Order-Aggregation-Rithmic-Connection-Does-Not-Support-Market-Order-Aggregation
* Removed the mandatory `15-second` "Collecting live data, please wait" delay. Data is now
fetched directly from Exo servers with a maximum `100ms` gap, so the only wait is the
connection handshake with the exchange.
* Coinbase no longer requires a user login to stream data.
* Settings flow reworked. The settings window no longer auto-closes and now updates the
current chart's settings live in view. Multi-monitor setups may still have issues; feedback
 welcome. Settings will still close if the chart is not yet fully loaded and rendering.
* DOM/Tape columns can be sorted by dragging the header.
* DOM/Tape columns can be resized by dragging the header edges.
* New setting: `Tape on left`.
* Dragging the Tape header past the middle of the DOM snaps it to the other side.
* Tab Groups can be cloned from the context menu.
* Tab Groups can be dragged between windows to redock, but must land on a target tab
group's tab pane.
* Added `Pre-Load All Group Tab Charts` to the group right-click menu.
* Added `CME ETH+RTH` and `Nasdaq ETH+RTH` default sessions.
* Session Manager now shows `UTC` and `Now` markers, updated live, so it can be used as
a standalone tool.
* Position tool fee structure for CME futures and stock instruments is now calculated
as $ per contract per side.
* DPI zoom with `Ctrl +/-`, with the current zoom level shown in the top right.
* Trackpad swipe left/right now pans the chart.
* Middle mouse button zooms the chart X/Y while held.
* Aggregated pair list can be folded up and down.

Bug fixes

* Mac/Windows crash with heavy workspaces fixed.
* Mac freezing when switching chart tabs fixed.
* Data discrepancy between live and reload fixed.
* `dxFeed` data discrepancies (live vs reload) fixed.
* `VWAP` now updates live.
* `DOM` stale bid/ask fixed.
* Cache loading fixed. On any misread it rebuilds the full chart and overwrites the cache.
* Big Trades: incorrect limit orders fixed.
* Big Trades: doubled or inconsistent market orders (live vs reload) on `dxFeed` fixed.
* Big Trades replays fixed. Time flow is now simulated accurately at any speed up to
`50,000x`.
* Mac `Cmd-D` maximize/restore fixed.
* Mac undo/redo/copy/paste fixed for different keyboard layouts.
* Mac trackpad sensitivity issues fixed.
* `TPO` last candle clusters no longer render with gaps, for both TPOFlow and normal
charts.
* `OFA > CS > Close` outside-VA arrows fixed.
* Extended square tool no longer hidden when outside the chart.
* Drawing tool context menu actions now propagate to synced charts.
* Color picker no longer closes when picking a color from the screen (monitor color picker).
* Split by Exchange Day now correctly respects the Session Start mark.
* CME weekly candles and sessions now start on Sunday.
* Split pane positions now restore to the exact positions they had before the app was closed.
* Active tab now scrolls into view when there are many tabs. 
Version 3.5.50 — 05/05/2026
* Mac only  cursor  sync hot-fixVersion 3.5.49 — 04/05/2026
* Binance connections completely fixed and stable
* Heavy workspaces slashed RAM footprint from 16 GB to ~250 MB (-98.5%)
* Go-To Date chart loading option
* Tools Ctrl-C, Ctrl-V, Ctrl-Z, Ctrl-Shift-Z
* Tools right click menu
* R:R the best in the industry Risk Management Tool with multi-position, multi-entry/exit
functions and proper math for all contract types, it can be as simple as possible or as
complex as it can get.
* Aggregated pairs indicator folding
* Completely refined data flow for live and reloaded aggregated charts, now they match
 within 0.5% error
* DOM columns can be re-ordered by drag
* Replay fixed
* Data -> Pre-Load Background Tabs button
* Many small fixesVersion 3.5.20 — 02/06/2026
* Binance USDT-M operations restored on  all web and desktop servers.
* Data gaps will auto-fill tomorrow 9am UTC.
* Please use this update  to make it work on desktop app.
* dxFeed time out values was significatnly increased to support long loading process. 

Version 3.5.19 — 02/06/2026  
Sessions Updates + Volatility Performance Fix
* Completely revamped session handling
* Sessions can be started→ended at any point in time with 1 minute precision
* Completely revamped Session Manager, sessions can be freely dragged with 15 min. snap.
If you need more precision, click the edit button.
* Default sessions changed CME USA/RTH/ETH NASDAQ Cash/RTH HKEX NIKKEI 225 to
correct hours from official exchange APIs
* Pair Selector as all-in-one convenient UI
* Mac version now uses native macOS socket layers to improve data performance to true
HFT levels
* Due to latest big volatility, some pairs were not loading due to server timeout — fixed
* Big Trades AI filtering sensitivity added: 1 → few trades, 50 → lot of trades
* Live/Reload data now matches 100% if your latency with the slowest exchange does not
exceed 500ms
* Dynamic Pair Aggregation: live data builds charts the same way as historic load data

 

Version 3.5.15 — 01/28/2026  
* A bug in Websocket library has caused to process live trades out of order, library
updated bug is gone. Please update to this version.
* This release include only data streaming, loading, merging fixes!
* Aggregated markets now collect live data exactly, you can combine  any
 Crypto / CME / Stock /ETF pair, f.e.  NQ with Magnificent 7
* All modes fixed: Reconstructed Market orders, Normal, Cross-Market aggregation,
 Synced prices etc. all been thoroughly tested
* Data flow from Historic into Live is using new merge algorithm so no trades are skipped
* Big trades Historic data matches exact with collected Live and Reloaded
* OI indicator NaN error fixed
* Color picker cancel color set to undefined fixed
* DOM asymmetric rendering fixed
* True Renko Orderflow candles
* Fixed rotation candle bug
* Fixed splits not restoring on re-open
* Fixed Antivirus false-positive detection

* New Quant specific stuff to early test, while preparing for Backtest engine :
* Tick Imbalance (TIB)
* Notional Value Bars (NVB) is simply achieved with Synthetic volume
* ENTROPY BARS (Exotica) Based on Shannon's information theory.
 
Version 3.5.3 — 01/19/2026 (preview)
A brand new version from the Exocharts team.

* Big Trades - both limit and market orders on the same chart,
aggregated markets too, replay too,
* Big Trades Realtime, try it in replay mode,
* TPO Flow, a dedicated TPO module with all the bells and whistles,
* FPBS Shading algo is completely new and reflects regime changes much more accurately,
* New Template Manager, community templates and workspaces are right around the corner,
* DOM added triple connection to the stream to capture full order book
and not compromise on speed,
* DOM performance is all fixed,
* Chart loading speed is greatly improved,
* Hundreds of fixes and improvements.
* Color picker -> Screen any color picker bug fixed
* AMD Zen3/Radeon crash fix
* Back to IPV4 and SSL_V1 to keep support for older servers running Exo

--- On a side note, this is not just a simple new version, this is a new benchmark
in orderflow trading. We rewrote all code into Java 25 with Project Panama and
the result is that charts are much smoother, memory consumption is greatly reduced,
we can now process 100M+ trades per second and there is still room to improve.
This way we laid the foundation for planned upcoming advanced market structure
analysis tools, and can now scaffold new ideas with much greater speed.,

--- This is thoroughly tested, but still subject to bugs. Expect a few hotfixes
in the near future until we gather more info from users and release the
full final version., Bug reports are welcome in ⁠bug-report
 
Version 3.4.3 — 11/23/2025
Hot Fix:
* Bybit DOM and rekts aligned with api changesVersion 3.4.2 — 07/15/2025
New Features:
* Hyperliquid liquidations now live 
Version 3.4.1 — 06/30/2025
New Features:
* Introduced Chart Sync: Enables multi-sync for Tabs, Symbols, Periods, and Drawings
(All previous Shift + Click functions have been replaced by the new Sync system.)
* Added Cluster Color Filters
* CPL/CPR tools now support time units in Minutes and Hours

Fixes:
* Fixed persistence issue with CPL/CPR Sessions
* Resolved DOM Sessions issue
* Fixed text field input issues on macOS
* Improved performance for tab dragging on macOS
* Resolved issue with the login screen not appearing
* Fixed blinking issue with TPO IB
* Fixed open cluster bug in TPO
* Corrected Rekt Volume paint behavior
* Fixed issue preventing paste into some input fields
* Loading status now hides correctly when toolbars are toggled off
* Improved performance when switching themes

Important Note:
If you use Grammarly Pro, please disable the Grammarly tab (Right click on Dock icon).
It may cause Exo (and other software) to freeze when enabled. 
Version 3.3.7 — 06/12/2025
* Fixed MacOS Pair Selector visibility issues
* CPL CPR opaque background showing main chart texts fixed
* Added Trading Sounds
* Chart bottom - Time-Zone and Session selectors fixed
* Free Mode disappearing candles fixed
* Trump coin can be used in Free Mode
* Fixed Aggregated NL NS when contract size not equal to 1
* Web Tools now have address bar, so you can enter any web address

Version 3.3.1 — 05/29/2025
* Added Accent color for Exo themes,
* TPO Poor High / Poor Low,
* Rekt price can be mapped to the last traded price, when rekt posted,
* Added chart screenshot button, it will copy image into memory and save into installation folder,
* NL/NS fixes,
* Mac version works when Grammarly is open

 
Version 3.2.9 — 05/22/2025
Introducing V3 – A Major Platform Overhaul

Version 3 (V3)

* Fully Rewritten UI

* All-New Workspaces Module
 
V2 → V3

* Dynamic Themes20 new color themes

* Bybit Trading SupportSPOT, INVERSE, and LINEAR

* Enhanced Market Data with DxFeed

* Platform Update

* Core Fixes and Improvements

  
Version 2.8.0 — 08/01/2024
2.8.0 Bug fix
Fixed window freezing when switching from Discord or Google Chrome or from Minimized state.
Fixed Windows 10/11 crash due to insufficient rights.

Note: NordVPNs new feature Threat Protection Pro does a lot of false positives and deletes the file after download
Solution Window: Since 2.8.0 we have rolled back to whitelisted installer dlls, please re-download again
Solution Mac: Please enable Cloud Based threat protection on NordVPN File protectionVersion 2.7.5 — 07/25/2024
2.7.5 Performance update
Due to latest Energy Saver features on OSes - performance went down on Exo Desktop quite a bit.
With this release we have fixed all these quirks.
Now charts are rendered 🚀super fast🚀 again.

 
Version 2.7.0 — 07/04/2024
v2.7.0 Stability release , highly recommended to update
  * Exo web tabs will retain config within Desktop Pro workspace
  * Coinbase data bugs fixed
  * Aggr data can now exclude Volume, OI, Rekts
  * Aggr data fixed when using multiple charts with the same pair
  * Aggr Rekts shown with same ratio as original when SyncPrice is on
  * Anchored VWAP tool fixed
  * Wake up from sleep will auto-restart mac/win
  * Mac version properly shows mouse cursors
  * Workspace loading halt fixed
  * KeyMap manager - added missing tools
  * Template files can be dragged to other folders
  * Indicator watermarks fixed
  * HRay tool can now have a text
  * HRay hotkey fixed
  * Confirmed working on MacOS 15 Sequoia

 
Version 2.5.0 — 06/11/2024
v2.5.0 Major release
   * Chart clusters can now indicate a 0.01% gain over the previous price cluster,
   creating a consistent appearance across various markets in any price range and for
   any tick size. This allows for the use of a single setup for TPO, TRev, PnF, etc.,
   to accommodate any level of volatility or price range. These changes does not impact
   CPL, CPR, MrK, or DOM.

   * Coinbase Spot has been added.
   * Aggregated charts now have price sync. and synthetic volume options.
   * Aggregated charts settings show last trade data to easily setup synthetic volume.
   * The OI Indicator can display data from multiple exchanges when aggregated.
   * Long loading charts will now be cached and loaded much faster on subsequent loads.
   * New - Brush Tool.
   * New  - Horizontal Ray Tool.
   * New - Text Tool.
   * Magnet Mode for drawing.
   * Drawing tools can now be used on multiple charts by holding Shift and selecting the
   charts to draw on.

   * Replay performance fixed for charts with 1k+ days loaded
   * The OFA tool suite (initial version).
   * DOM Hotkeys have been added.
   * CS Min/Max delta text mode is now available.
   * Multiple charts (select by holding Shift) can now load the same pair.
   * Fixed monthly VWAP when the month rolls over with the week.
   * Added Candle body opacity options.
   * TPO POC Rays now have custom width settings.
   * Chart Settings now include Fast mode ratio (lower ratio shows more data).
   * Naked POC Look Back and Look Forward settings are now available.
   * The Naked POC Hide miss shot looking forward feature has been added to aid in
   identifying npoc clouds.

   * TPO Single Prints and Tails can now have custom width.
   * Keyboard shortcut (Ctrl-F) to maximize/restore chart.
   * Rekt Volume is now available.
   * OI Delta text mode is now included.
   * FPBS constant font size.
   * Delta candle chart, when using small period has been fixed.
   * dxFeed API endpoints have been updated for new infrastructure.

Version 2.3.8 — 05/01/2024
v2.3.8 HotFix
  * Fixed Monthly TPOVersion 2.3.5 — 12/12/2023
v2.3.5 Data feed update
  * Added Bitget Futures exchange
  * Added Bitget Spot exchange
  * Added Okx Futures exchange
  * Added Okx Spot exchange
  * Added Woox exchange
  * New Synthetic Volume mode for Coin-M and Okx cotracts when contract value other than 1 
Version 2.2.0 — 17/11/2023
v2.2.0 Update
  * Bybit connector rewriten for api V5 for better stability
  * Reconnect issues fixed
  * TPO session split fixes 
Version 2.0.1 — 18/05/2023
v2.0.1 HotFix
  * Fixed TRev, and other range candle replay
  * dxFeed connector fixes
  * VWAP StDev bands can be set on top
  * Last TPO position fixed
  * Rendering performance fixes 
Version 2.0.0 — 27/04/2023
 Major v2.0 release
 Whats new:
  * Binance USDT-M
  * Binance COIN-M
  * Binance Spot
  * Binance USA
  * 1-click Replay
  * OI, NL, NS Profiles
  * Marker, CPL, CPL session filters
  * Many minor fixes and loading performance improvement.
  * Mac M1 Max, M2 Max support 
Version 1.103.0 Beta — 31/01/2023
 1.103.0 HotFix, Bybit servers not responding in some regions, this will fix the issue.Version 1.101.0 Beta — 18/01/2023
 1.101.0 Important hotfix for TV drag glitch, fixes other web tools drag events.Version 1.100.0 Beta — 18/01/2023

 SHIBDOGESOL

Track prgress on Clickup

**https://help.exocharts.com/hc/en-us/articles/4409011080465-MacOs-security-issue
 Version 1.99.1 Beta — 22/12/2022
1.99.1 Build, includes many performance updates and CME, Eurex, Nasdaq integrations

* dxFeed stable and ready to use, we will announce once it will be enabled on get.dxfeed.com
* Cloning Tabs added
* Imbalance calculation for gap bars fixed
* Cloning DOM template fixed * New DOM default color scheme
* Last drawing tool does not delete fixed * DOM disconnecting after long run fixed
* Reset group fixed * Legacy divergences added back
* Drawing Tools glitching when panning chart fixed
* Drawing Tools - Profile, Square, Measure if selected can be dragged by holding any area
* Drawing Tools - settings opening on drag start fixed
* Drawing Tools - Profile: Send Back fixed * Template loading by numpad fixed
* Flickering of Imbalances fixed
* Last price flickering fixed
* Performance drop after adding few Fib tools fixed
* TPO Decoupled from orderflow now it can draw both with separate ticks
* TPO Profile opacity
* TPO Letter opacity
* TPO Profiles width can be multiplied for small period TPO's
* Price scale, Time scale, Indicator border width can be changed.
* VWAP render performance fixed
* TPO Merge, MergeX font size fixed for retina displays
* Session Candle period added to the chart
* Faded Delta clusters fixed
* Max zoom out level significantly increased
* CPL not showing DOM fixed
* TRev and PnF performance fixed.
* 30-50% less RAM usage
* Default chart theme adjusted
* dxFeed is waiting for approval from dxDevsVersion 1.95.0 Beta — 23/10/2022

 Press ... Drag ... Release

 Click ... Move .. Click

 Version 1.85.5 Beta — 20/10/2022
1.85.5 maintenance release before CME and Stonks, it is a stable reference version for longer term

* Bar Candle / Embedded bar candle modes
* POC text custom color
* POC Borders full-width option
* CPL/CRP DOM and DOM incomplete snapshot on reconnect fixed
* Imbalance boxes visual fixes
* Embed candles align fixes
* Chart and DOM font selector
* Font size ratio height/width setting
* Locale format for full numbers
* DOM (CPL/CPR) Setting “Text Dual Flipped”
* Dual POC for CPR DOM
* Drawing tools bugs fixed
* Chinese locale characters fixed
* Hidden in the background charts will not auto-load for memory saving
* Memory leaks fixed
* CPU usage reduced 30%
 
Version 1.70.3 Beta — 20/08/2022
 Release 1.70.3 - New Tab System
* Primary and Siblings can have Groups
* Groups can be re-ordered, renamed dragged out the window or into the other window menu
* Groups can be Anchored (normal way) or De-Anchored (unlock icon or dbl-click on header)
* De-Anchored panes can be moved around or dropped on empty space to create another drag pane
* Tabs can be reamed and reordered
* Old workspaces can be imported but older Exo-Pro versions won't understand 1.70.0+ workspaces (backup your current workspace)
* Design unification with Exo-Web
* Couple dozen bugs fixed reported by users
* Hyblock added to web-tools
* Vematrade added to web-tools  
Version 1.18.5 Beta — 20/08/2022
* Global cursor
* Keymap
* TPL load by keys
* Delta divergences
* TSize delta divergences
* Native/Borderless window switching
* Performance tweaks
* DOM Bid-Ask combine in one column
* Improved Web template import for markers and TPO
* Load only template colors added back 
Version 1.10.55 Beta — 04/06/2022
TPO ModeTPO Letter
TealsStreet terminal

  
Version 1.10.17 Beta — 18/05/2022
- Import/Export workspace files (*.ewp)
- Workspace loading fixed Fixed "Protocol Error" when connected through slow WiFi
- Performance of TRev 42-26 charts significantly improved when using TPO mode
  and 30 days of history
* TPO and Vwap can be split by Exchange Day and Chart Day,
* Additional time axis markers Day, Exchange Day, UTC+00 start
* Normalization is back in Data Source settings panel
* TPO bug fixes
* Mac another stability fix attempt, please update to Monterey 12.4
 
Version 1.9.86 Beta — 28/04/2022
- HotFix please update immediateley
- Added TPO Session Bar
- Fixed VPOC text
- Fixed TPO Open/Close arrows
- Mac ARM M1 performance is back 
Version 1.9.80 Beta — 28/04/2022
- VWAP Indicator
- Stacked Imbalance Indicator
- Data Source - Synthetic Volume feature added for Chart, CPL, CPR, DOM
- Tools can be drawn outside candle chart
- TPO: VPOC and TPOC can be shown simultaneously
- TPO: VAL, VAH, IB, SP, BT, ST, TPOC, VPOC now can be extended to the
  right with price marker and label
- TPO: Volume profile can be underlayed behind TPO profile
- TPO: Single Print -> Show only first print option added
- Tools drawing freezes when right click fixed
- Imbalance boxes drawing on zoom fixed
- Tabs disappear when single chart in workspace fixed
- CS text overlays on Retina Mac bug fixed
- Dynamic profile can be transparent
- Dynamic profile text overlays main chart bug fixed
- Dynamic profile Send To Back function
- Extended levels added to Fib Tool
- TPO - Delta overlay fixed
- TPO - Merging Volume Profile broken fixed
- TPO - First session impossible to merge fixed
- CPR DOM bug fixed
- Session names showing incorrect fixed
- MP Statistics overflow on MAC fixed
- Occasional crash on windows fixed
- Startup now properly detects fastest video entry Vulkan|Metal|OpenGL|DirectXVersion 1.9.40 Beta — 30/03/2022
- Added Delta profile by delta feature
- Added DOM reset all button
- Fixed drawing tool blinking
- Another attempt to optimize M1 and Mac stability
Version 1.9.34 Beta — 12/03/2022
- All Libraries were updated to the latest with dozens of security patches
- Java 17.0.2+8 update
- Chromium engine 98 update
- Now MacOSX app is pure native, meaning ARM built on M1 will be much faster
Version 1.9.24 Beta — 27/02/2022
- Partially mac crash chased downVersion 1.9.22  Beta — 18/02/2022
- TREV Live candle now prints correctly
- Some performance issues fixed
- Mac M1 new libraries changedVersion 1.9.19 Beta — 16/02/2022

 Normalize candles

 Version 1.9.09 Beta — 09/02/2022
- Web Tools added:
  - Limited set of publicly accessible websites with Exocharts Pro tab system
  - Small set of the best crypto tools
* Web Tools is using Google Chromium open-source browser, which is similar
  to Chrome in all ways including security. You still need to login into all
  websites, this is a separate browserVersion 1.9.04 Beta — 28/01/2022
- HotFix of the Hotfix: Tools flickerVersion 1.9.03 Beta — 28/01/2022
- Hotfix, pleas update: Pair favorites
- Mac safe sleep recovery fixed
- FPBS Tsize not updating fixed
 Version 1.9.0 Beta — 28/01/2022

- Workspaces are now a SET of Windows
- DOM Headers added
- DOM Performance increased
- UI Redesigned
- Connection stability fixes 
- MAC users: Only Monterey 12.1+ supported (BigSur and lower removed from the support)
- Many small fixes

Version 1.8.41 Beta — 04/01/2022

- M1 Fallback update until we get an update from google 

Version 1.8.40 Beta — 02/01/2022

- HotFix
- Session split fixed, now works for all modes (TPO and Normal )
- Fixed reported freezing issues
- Fixed TPO last volume profile update
- TR 24-16 TPO now working properly

 
Version 1.8.30 Beta — 30/12/2021
- Borderless workspace
- UI colors changed close to the web version
- TSize auto-calculation fixed
- Scrolling over any axis will zoom in/out
- Fixed Mac trackpad support out of the box
- NL/NS/FPBS Session split fixed
- Fixed Rekt updating issue
- M1 ARM native libraries updated
- Fixed crashing issues
- Many UX tunings
- Workspace loading crash fixed

Version 1.8.20 Beta — 19/12/2021

 
Exo-Quant Console

 

 

Version 1.8.08 Beta — 07/12/2021

- Stability fixes
- MAC M1 ARM build added
- MAC right click with trackpad added
- MAC trackpad pan while holding Shift added
- Fixed flickers with M1 graphics unit
- Fixed app crashing randomly (windows)
- Fixed CPL CPR resize on retina display
- FPBS updating data fixed
Version 1.8.06 Beta — 05/12/2021

- Hot-Fix Update

Version 1.8.01 Beta — 03/12/2021

- DOM & Tape added
- Dark/White theme quick switch added
- Template sessions now imported with 1.8.0+ *.etp (please re-export templates)
- TSize can now be in Market mode while Chart is in Limit mode (like on Web)
- Web now imports sessions
- TPO sessions can have separate colors
- Previous month Markers added
- Markers Tick can be synced with chart
- Markers' data discrepancy fixed
- Many performance and freeze issues fixed
- 80% of bug requests from app form fixed
- Java upgraded to version 17
- Apple M1+ support added

Version 1.7.01/03 Beta  — 11/10/2021

- Chart performance is just on the NEXT LEVEL Engine was completely rewritten
  on OpenGL/DirectX11/Metal
- Many bug fixes from the previous version,
- MacOSX version released

Version 1.4.00 Beta — 30/06/2021

- Java 15 update
- Dynamic Profile tool
- Measure tool
- VWAPs can be anchored to the end
- Delta Ladder Profile (shows delta as diagram)
- dEQ, pdEQ, wEQ, pwEQ, mEQ for Auto-Markers
- IB and VA Lines are now visible
- Right click to re-download data if it has gaps

Version 0.798 closed Beta— 15/10/2020

-First version


---

## Do you offer discounts or coupon codes?

<https://help.exocharts.com/hc/en-us/articles/4409292541073-Do-you-offer-discounts-or-coupon-codes>

Do you offer discounts?

 

Yes, the price of the Exocharts.com service is discounted by 12% when you buy a 3-month subscription and 23% for a 6-month subscription.

 

Do you offer coupon codes?

 

No, currently, we do not have any active coupon codes.


---

## Why TPO POC/VAH/VAL  and marker are different?

<https://help.exocharts.com/hc/en-us/articles/4409276480785-Why-TPO-POC-VAH-VAL-and-marker-are-different>

TPO POC, VAH, VAL, and marker levels may differ from those on other chart types because TPO charts use a different calculation method.
The main reason is that TPO profiles are based on time, while standard profiles or cluster-based charts are usually based on volume. Because they measure different market activity, their POC, VAH, VAL, and marker levels will not always match.
In addition, settings such as tick size and Value Area percentage can also affect the result.
Why this happens
A TPO profile is based on time at price.
TPO stands for Time, Price, Opportunity. In a TPO profile, each letter represents a time period, typically 30 minutes. As a result, the profile reflects how much time the market spent at each price level.
A standard profile or embedded cluster chart is usually based on volume at price.
This means that even when both charts are applied to the same market and session, their POC, VAH, VAL, and marker levels can still be different because one is calculated from time distribution and the other from volume distribution.
Settings that affect TPO POC, VAH, VAL, and markers
Even within the same chart type, levels may differ if the settings are not the same.
Tick size
Tick size has a direct impact on profile calculation. If two charts use different tick sizes, their profile structure will be different, which can lead to different POC, VAH, VAL, and marker levels.
In some cases, the Value Area settings window does not display a separate field for tick size. This means the Value Area uses the tick size currently selected for the chart.
You can change the chart tick size in the function row at the top of the screen. Once changed, the Value Area calculation will use that updated tick size as well.
For a daily TPO chart, a tick size of 50 is commonly used.
Value Area percentage
The VA% setting also changes the Value Area boundaries.
If one chart uses a different VA% value than another, the VAH and VAL levels will not match.
A commonly used setting is 68%, as it approximately corresponds to one standard deviation around the POC. You can adjust this value directly in the VA% field according to your preference.
What to check if the levels do not match
If your TPO POC, VAH, VAL, or markers are different from another chart, check the following:

- whether the chart is TPO-based or volume-based

- the tick size used in the chart

- the VA% setting

Even if the instrument and session are the same, the levels may still differ if the chart logic or settings are different.
How to compare the difference
One practical way to understand the difference is to overlay a TPO profile with a volume profile.
This allows you to compare time-based and volume-based Value Areas on the same chart and see how their POC, VAH, VAL, and markers differ. This can be especially useful when analyzing market structure and changes in participation.
Summary
TPO POC, VAH, VAL, and markers are different because TPO charts are based on time, while standard profiles are usually based on volume. Tick size and VA% settings can also change the result.
To reduce discrepancies, make sure the relevant settings match. However, even with the same settings, TPO and volume-based charts can still produce different levels because they are built on different calculation concepts.


---

## My Exocharts Pro token has expired

<https://help.exocharts.com/hc/en-us/articles/4409162770193-My-Exocharts-Pro-token-has-expired>

My Exocharts Pro token has expired

 

The most common reason is that you have an old version of Exocharts Desktop Pro or your premium subscription has come to an end.

Please follow the links to:

Check your subscription status: https://exocharts.com/status/;

Download the newest Desktop Pro version: https://exocharts.com/status/desktop/token.


---

## Where can I change mouse zoom sensitivity?

<https://help.exocharts.com/hc/en-us/articles/4409019404689-Where-can-I-change-mouse-zoom-sensitivity>

Where can I change mouse zoom sensitivity?

Go to Settings --> Chart --> Mouse zoom sensitivity


---

## POC (Point of Control)

<https://help.exocharts.com/hc/en-us/articles/4408860257553-POC-Point-of-Control>

POC (Point of control):

 

The POC toolbar plug-in can be accessed by selecting the following icon on the left side of your charts screen:

Show POC -  Enabling this setting reveals the POC of each candle on your chart by highlighting the area in a default colour of red (Visible only when POC fill is enabled).

 

POC border - Enabling this setting further distinguishes the POC of each candle on your chart by surrounding the exterior in a default white border. 

 

POC Fill - Enabling this setting, fills the POC area of each candle in a highlight colour. 

 

Naked POC for VA - Enable this setting, to extend the POC area on your chart representative by a red line.

 

Use RAW POC - Enable this setting, to alter the POC based on a tick size of 1 of the chosen asset. 

 

POC settings...- Select this link to direct you to the VA,POC, Imbalance settings area where further adjustments can be made to the POC settings.


---

## Line tool settings

<https://help.exocharts.com/hc/en-us/articles/4408769887121-Line-tool-settings>

Line tool settings:

The line tool most commonly used in technical analysis  to draw  support and resistance areas by drawing lines along swing highs and lows. Line tool has 6 built-in pre-sets  (Line, Ray, XLine, Arrow, Support Zone, Resistance Zone). Every pre-set created, by customizing settings. Users could create them on presets or edit already existing ones.

1 - Line Col. / Grad. / Width: changes line color / enables line gradient and changes gradient color / changes line width, min - 1, max - 20;

2 - Dash custom / defined: changes line to custom dashed view, dashing frequency min 1, max - 50/ defined line type from the list;

3 - Extend Left / Right: extends line to the left, or right side of the screen;

4 - Arrow Left / Right: adds an arrows to the left and right sides of the line;

5 - Lock: lock line location on the chart screen;

Bottom panel:

6 - Save: saves changes under present preset;

7 - Save new: duplicates preset and saves changes as a new preset;

8 - Set default: sets as default preset, every new line will be loaded under this preset;

9 - Reset: resets preset to default values;

10 - Remove: deletes preset unrecoverably.


---

## Zig-Zag settings

<https://help.exocharts.com/hc/en-us/articles/4408306464785-Zig-Zag-settings>

Zig-Zag settings

1 - Group with Zig-Zag: switch on/off Zig-Zag indicator;

2 - ZigZag leg minimum %: defines Zig-Zag line reversal conditions, delta value in percentage, min - 0,01, max - 100;

3 - Sync OI/NL/NS Zig-Zags with: synchronizes OI Zig-Zag reversal points, on the time scale, with selected Zig-Zag. OI Zig-Zag will redrawn according to selected Zig-Zag reversal points; 

         None - No synchronization;

         OI Zig-Zag - displays OI Zig-Zag;

         NL Zig-Zag - OI Zig-Zag redrawn by NL reversal points;

         NS Zig-Zag - OI Zig-Zag redrawn by NS reversal points;


---

## Zig-Zag settings

<https://help.exocharts.com/hc/en-us/articles/4408306446993-Zig-Zag-settings>

Zig-Zag settings

The Zig-Zag indicator plots points on a chart whenever values change by a percentage greater than a pre-chosen variable. Straight lines are then drawn, connecting these points, to create a statistical graph in which the observation of OI can be made easier.

1 - Group with Zig-Zag: switch on/off Zig-Zag indicator;

2 - ZigZag leg minimum %: defines Zig-Zag line reversal conditions, delta value in percentage, min - 0,01, max - 100;

3 - Sync OI/NL/NS Zig-Zags with: synchronizes OI Zig-Zag reversal points, on the time scale, with selected Zig-Zag. OI Zig-Zag will redrawn according to selected Zig-Zag reversal points; 

         None - No synchronization;

         OI Zig-Zag - displays OI Zig-Zag;

         NL Zig-Zag - OI Zig-Zag redrawn by NL reversal points;

         NS Zig-Zag - OI Zig-Zag redrawn by NS reversal points;


---

## CVD Line settings

<https://help.exocharts.com/hc/en-us/articles/4408306405393-CVD-Line-settings>

CVD Line settings

CVD line optionally display accumulated volume delta trend line. Line view could be useful identifying CVD trend from the different period, because line accumulation period could defined separately from delta bars.

1 - Show CVD line: enables, or disables CVD line view;

2 - CVD line type: changes accumulated value calculation period;

         Session - accumulation period start form beginning of the session;

         Visible range - accumulation period start form visible range beginning on the left of the chart;

         Full data - accumulation calculation period starts from beginning of the candle period lookback settings;

3 - CVD line width: changes CVD line width, min -1, max - 10;

4 - CVD line color: changes CVD line color.


---

## Levels settings

<https://help.exocharts.com/hc/en-us/articles/4408314620689-Levels-settings>

Levels settings

Levels settings are user entered values that override default levels' values. Starting from the highest 7th level, every level below’s value, must be less, or equal than the previous one.

1 - Override levels manually: enable/disable manual levels configuration;

2 - Show TSize levels (manual):

3 -         Level 7: (...) - The highest level, the value could not be changed manually because it takes all the trades which higher than value on the 6th level. Could be switched on or off;

4 -          Level 6: (...) - this level shows trades whose values are between the value from the level below and value defined on this level. Could be switched on or off;

5 -          Level 5: (...) - this level shows trades whose values are between the value from the level below and value defined on this level. Could be switched on or off;

6 -          Level 4: (...) - this level shows trades whose values are between the value from the level below and value defined on this level. Could be switched on or off;

7 -          Level 3: (...) - this level shows trades whose values are between the value from the level below and value defined on this level. Could be switched on or off;

8 -          Level 2: (...) - this level shows trades whose values are between the value from the level below and value defined on this level. Could be switched on or off;

9 -          Level 1: (...) - lowest level shows trades whose values are between zero and value defined on this level. Could be switched on or off;

10 - Days look back for auto-levels: changes  AI Fill calculation period. AI calculates levels according to the defined period;

11 - AI Fill: recalculate levels according the defined lookback period. After AI recalculation the chart must be rebuilded by pressing Rebuild Chart button beside AI Fill button.


---

## Volume row settings

<https://help.exocharts.com/hc/en-us/articles/4408306082193-Volume-row-settings>

Volume row settings

Volume row displays the volume traded in the candle. The volume size could be filtered by selecting different TSize from the Volume source.

1 - Row type: Volume (preselected); 

2 - Volume source:

         Candle volume - whole candle trades volume calculated;

         TSize 7 volume - trades over 6000 contracts separated;

         TSize 6 volume - trades between 5000 - 6000 contracts distinguished;

         TSize 5 volume - trades between 4000 - 5000 contracts distinguished;

         TSize 4 volume - trades between 3000 - 4000 contracts distinguished;

         TSize 3 volume - trades between 2000 - 3000 contracts distinguished;

         TSize 2 volume - trades between 1000 - 2000 contracts distinguished;

         TSize 1 volume - trades less than 1000 contracts distinguished;

3 - Volume background color: changes volume row background color;

4 - Color grade steps: changes background color grading steps, min - 2, max - 100;

5 - Color grade stop %: changes minimum density of the background color, the bigger the value, the less density range is taken, min - 10, max - 100;

6 - Fade text: changes grading target, instead of cell background faded, the text is faded. When option selected, additional checkbox appears, where text background color could be changed;

7 - Short numbers: shortens long numbers to millions expression;

8 - Inverse color fading: inverting color fading either the text, or background color if "Faded text" color box is unselected;  

9- + Add row: ads new row below the present row;

10- Delete row: deletes the present row;


---

## Last price settings

<https://help.exocharts.com/hc/en-us/articles/4408165865617-Last-price-settings>

Last price settings

1. Show Last price - 

Enable this setting in order to display the current price of the asset your are viewing. Alter the colour of the box beside it to change the colour appearance of the last price's label/tag.

The image above is a recently added feature to exo and allows you to change the positioning of the label of the last price.

By choosing any box on the left hand side you position the label beside the most recent candle printed on your chart. By choosing any box on the right hand side you position the label beside the time axis and the current prices highlighted price.

The 3 rows adjust the vertical positioning of the label, where when a line or dashed line is enabled the label can either be on top/ aligned with/ or below the line.

2. Show line / Dashed - 

Enable this setting to display a horizontal line which stretches from the the assets price on the y- axis, to the most recently printed candle on your charts screen. Enabling the box on the right side, alters the appearance of the line to be dashed, allowing you to remove noise from your charts screen. 

3. Extend left - 

By enabling the extend left box, you stretch the label and line, if selected, to be positioned to the far left hand side of your chart.

4. Show Label / Bordered - 

The show label setting displays the symbol you are using on your charts screen. Enable the box on the right in order to surround the symbol in a border who's outline colour is that of the chosen colour for your last price. 

5. Show Price / Bordered - 

Enable the show price setting to display a highlighted area on the y-axis (price) of where the current assets price is. enable the box on its right to surround it in a border.


---

## Session settings

<https://help.exocharts.com/hc/en-us/articles/4408071832081-Session-settings>

Session settings:

Session Settings can be found via the following: 

> Right-click on your charts screen that you would like to change.

> Select "Chart Settings".

> Select the the Session category on the left hand side.

1. Exchange Sessions - 

Alter the session box to re-adjust the session zone you are trading within. The following are the available sessions to choose from (as well as being to create and add new sessions of your own, to suit your trading preferences):

id: 1 Default UTC 

id: 2 Vilnius LT

id: 3 Tokyo TSE

id: 4 Hong Kong HKEX 

id: 5 NASDAQ USA 

id: 6 CME USA 

id: 7 London LSE 

id: 8 Tok.Lon.NY.

id: 9 Crypto 

id: 10 Default 10 

UCT +0 is utilised as a base to calculate trading events and sessions. Also to determine the start of the day, week, month and year.

2. Chart Time Zone:

This function allows you to alter the time zone displayed on your charts screen. The time zones are listed in alphabetical order and vary precisely based on the region you are allocated in. As a result, exo desktop alters the time specifically for you.

3. Session marker font size - 

Alter the numerical  value of this box to adjust the font size used to display the session time zone. This is displayed towards the bottom of your charts screen and at every new session interval.

4. Show Chart Day Start markers - 

Enable this setting to display a clear vertical line on your charts screen that indicates the start of your charts day. This is based off of your chosen chart time zone. 

5. Show Exchange Day Start markers - 

Enable this setting to display a clear vertical line on your charts screen that indicates the start of your exchanges day. This is based off of your chosen chart session time zone. 

6. Show UTC+00 Start markers - 

Enable this setting to display a clear vertical line on your charts screen that indicates where UTC+00 session zone begins.

7. New Candle at session start - 

This setting being enabled, permits the computational system in exo-desktop to have a recurring candle printing process once each session has ended. Adjusting this setting requires you to rebuild your chart. 

8. Manage Sessions - 

Selecting this setting option allows you to add, delete and adjust your Exchange sessions.


---

## Volume Profile

<https://help.exocharts.com/hc/en-us/articles/4406165274897-Volume-Profile>

Volume Profile 

 

The Volume Profile cluster type, represents the total volume traded at specific prices during the candle rotation period. This results in a statistical distributional spread of traded prices.

An example of Volume profile clusters with default settings, showing the main elements:

- Point of Control (POC) - The price within the rotation period at which the most volume was traded (Red bar).

- VA (Value Area) - The price range in which a specified percentage of the total volume of the profile was traded. This percentage is by default 68% as this approximates one standard deviation from the POC (Light grey bars. Bars outside the VA are transparent and appear darker).

- VAH (Value Area High) - The highest price within the Value Area.

- VAL (Value Area Low) - The lowest price within the Value Area.

The Volume Profile Cluster is an overlay that can be used on any type of chart to show more information on the volume traded of an asset. It reveals how much of an asset was traded at a specific price level.

In a simple volume chart, you can see that each candle represents the specific volume you set, meaning that each candle might represent 500,000 bitcoins traded, for example. However, you only see aggregated information.

With the Volume Profile Cluster active, you can dig deeper into each candle, as you will be able to see the volumes traded at each price point within the candle, for more accurate data.

The Volume Profile Cluster overlay can be activated on any type of chart to show you more details about the influence on the greater volume of orders, at specific price levels. Thus, when the market reaches that specific price, you can better estimate how traders will react.

For example, a price point with a high volume of trading is indicative of a healthy trend in prices current direction. Conversely, a price point with a low volume of trading is indicative of an unhealthy trend in prices current direction, suggests a reversal of price action or a failed auction (price breaches into a new area of price on low volume is indicative of price to return to the previous VA as it is rejected by the market).

For an even more accurate understanding of what is occurring in the market, you can activate the Text: Volume, Delta, or Bid-Ask options, which will show you the exact volume, Delta, or Bid-Ask figures, as you can see below.

You can also activate Imbalances, which shows where there are proportionally more buyers or sellers, with the most commonly used percentages being 250%, 300%, and 400%.

An imbalance on the buy-side indicates that the quantity purchased was greater than the amount traded on the bid by the specific ratio being used. The reverse is true of an imbalance on the sell-side.

Imbalances can provide one with trading opportunities, as it signals to traders of a possible break-down/up of price, as imbalances begin to stack (3 or more imbalances on top of each other) is signalling that there’s an overwhelming amount of aggressive buyers or sellers in the market. In combination with the volume profile overlay, allows you to see the most influenced areas of imbalances.

In Exocharts, you also have the option of adjusting how you see each candle. For example, you can select the standard bordered candle and use the overlay on top of it. However, in some cases, you might find it difficult to see exactly what’s going on.

So, you can choose other options, such as having no candle printed at all, or simply a border candle, so you can still see the Open, High, Low, and Close, without it interfering so much with other data.

Note that you can adjust the level of detail you see by adjusting tick size, which will help eliminate some noise.

For example, if you set your tick size to 1, you will see the volume traded for every tick of the price. This is often too “micro” of a view, and the noise can make it difficult to see what is happening. Therefore, it might be a better option to increase tick size to eliminate unnecessary noise.

Of course, this also depends on how much price moves within a candle. The more extensive the price movement, the larger you will likely want your tick size to be.

 

Using Volume profiles

Volume profiles show what prices the market is willing to accept, and what prices the market rejects. Knowing the willingness of market participants to trade at certain price ranges can aid you in estimating the behaviour of the market when price is at those levels. The more volume at a level, the more willing the market is the trade there and the stronger the "attraction" of the price to that level, while the less volume at a level, the more likely the level is to be rejected.


---

## Basic concepts

<https://help.exocharts.com/hc/en-us/articles/4406161727121-Basic-concepts>

Basic Concepts

 

The Japanese Candlestick Chart

Candlestick charts were developed in Japan in the 1700s, more than a century before the West came up with bar charts. Munehisa Homma, realized price was affected by traders’ emotions and not just supply and demand. The candlestick chart was created to help traders see the impact of these emotions on the market.

Candlesticks show price movement by using two colors. One color indicates that price is dropping, while the other shows that price is rising.

Traders can use candlesticks and the patterns they form to decide on their trading strategy in the short term. For example, a specific pattern made up of multiple candlesticks could represent a continuation of a trend or a reversal. A particular candlestick formation could indicate an entry or exit point.

 

What Is a Candlestick Chart?

A candlestick chart is a chart comprised of individual candlesticks, like the ones pictured below.

A candlestick consists of two main elements: the real body and one or two wicks, (also referred to as upper and lower shadows). At the top of the candle is the upper wick, while at the bottom is the lower wick.

The real body represents the range between the open and closing price of a particular time frame.

A red [or bear] candle indicates that price closed lower than it opened. Conversely, a green [or bull] candle shows that price closed higher than it opened.

Wicks show the highest and lowest prices of that candlestick’s time frame. Sometimes, candlesticks will be missing one or both wicks.

For a bear candle, a missing lower wick indicates that price didn’t move below the close of the candle. A missing upper wick shows that price didn’t move above the open price. The reverse applies to a bull candle.

Traders can choose the time frame based on their trading preferences. Time frames usually range between 30 seconds and one month, with each candlestick showing price movements during that period.

 

Candlestick Charts vs. Bar Charts

Candlestick charts and bar charts provide the same information, but it’s displayed differently. Candlestick charts offer a better visual representation than bar charts.

The thicker bodies better show the difference between the open and close. They also make the highs and lows of the timeframe more obvious.

Bar Chart

Candlestick Chart

The top chart shows colored bars, while the bottom chart shows colored candlesticks. Depending on the trading/charting platform, traders can usually change the colors to suit their preferences.

However, the most common colors tend to be red or black for bear candlesticks (when price closes below the open) and green or white for bull candlesticks (when price closes above the open).

 

Order Flow Analysis

In order flow analysis, charts show the volumes traded on bid and ask, and not just price. Therefore, instead of just seeing the prices at which trades occurred, you’ll also see the volume of trades both on the buy and sell side.

Since it relies on current data, the advantage of order flow analysis is that it provides valuable insight into market conditions and psychology. It also provides the aid for the confirmation for tops and bottoms, helps you see where supply and demand have changed, and more. 

A traditional candlestick chart only plots price movement, showing the open, high, low, and close prices for a particular timeframe. An order flow chart, on the other hand, also shows how much was bought and sold. In other words, you can clearly see the strength of the sellers and the buyers.

Proponents of order flow analysis believe that a trader should focus on how the market is moving and not be distracted by external fundamental data.

For example, fundamental analysis might make efficient predictions in the long term, but it might be entirely wrong for the short term. Hence, those who are wanting to trade short-term movements in the markets mustn’t rely heavily on fundamental data. An example of fundamental data would be information provided by news channels and the media, concerning the finances of a person or certain group of people.

Is Order Flow a Form of Technical Analysis?

Based on the approach order flow analysis uses, some might believe it is another form of technical analysis, but that is not entirely accurate.

Technical analysis, depends on using tools, which are mathematically programmed to, make an assumption on where price changes may occur at, for instance the Fibonacci retracement tool is commonly used for technical analysis.

On the other hand, order flow analysis allows traders to see how the marketing is changing in real-time, with the provided statistical information previously mentioned. Order flow analysis therefore allows you to make immediate informed decisions, which when put alongside technical analysis instruments creating confluence, enhances the abilities a trader has to minimise losses and maximise gains.

 

Benefits of Order Flow Analysis

While price is a function of supply and demand, as technical analysis assumes, that’s not the full picture. Supply and demand are driven by people’s emotions – their needs and what they believe their needs will be in the future.

With order flow analysis, you can see clearly where buyers and sellers are entering the market. An order flow chart allows you to determine the strength of the buyers and sellers, to see weak lows and highs, and more. Essentially, it lets you make far more informed decisions.

It also allows you to see what is happening in the market right at that moment, allowing you to make the most of trading opportunities as they appear.

Other benefits of order flow trading include:

-
Helping you to see when market behavior will change as it’s happening

-
Showing you reasons based on data given, why price changed direction at a particular level

-
Revealing changes in supply and demand, so you know if and when to get out of a losing trade

-
Enabling you to determine when to open a trade 

-
Allowing you to trade with far less risk and stress.

Order flow analysis eliminates the noise, allowing traders to focus on what is happening in the market. After all, a chart filled with a slew of indicators might indicate price will rise, but that is not necessarily what’s going to happen. Likewise, fundamental analysis might indicate the market will correct, but what might happen is not always what will happen.

 

Cryptocurrency Exchanges: An Overview

A cryptocurrency exchange, also known as digital currency exchange (DCE), allows you to buy or sell cryptocurrencies using fiat currencies and digital assets. Essentially, it’s a system that matches sellers and buyers.

Fiat describes currencies that have been declared legal tender by a country’s government, such as U.S. dollars, euros, yen, pounds, rand, and yuan. Digital assets represent electronic items, such as domain names, cryptocurrencies, and files.

Typically, cryptocurrencies are open 24/7, so you can trade day and night. Some of these businesses operate exclusively online, while others also offer their services in physical locations. However, online platforms are the most prevalent.  

 

Types of Exchanges

Cryptocurrency exchanges can differ significantly from one another, especially in terms of the features and options they offer. Some, for example, are set up to appeal more to traders, while others are dedicated to people who want to buy or sell cryptocurrencies quickly.

Furthermore, cryptocurrency exchanges can be centralized or decentralized.

 

Centralized Exchanges

Centralized exchanges tend to be operated by a company that makes a profit from the fees they charge. In this case, the exchange controls the funds, and the transactions are not anonymous since the company has to meet Know Your Customer (KYC) regulations.

Transactions are carried out using methods offered by a central authority that supervises daily operations.

A centralized exchange has the advantage of high liquidity but the disadvantage of a higher risk of being targeted by hackers.

 

Decentralized Exchanges

Decentralized exchanges don’t rely on third-party services. As such, users control their funds, which means there is a lower risk of price manipulation and fraud.

In this case, all transactions are completely anonymous since there is no entity that needs to conform to Know Your Customer [KYC] rules.

The advantage is limited exposure to theft and hacking, while the drawback is a lower level of liquidity.

 

How It Works

First, it’s important to clarify that exchanges do not affect price in any way. Like with any other financial market, the price fluctuates based on supply and demand.

To purchase cryptocurrency through an exchange, you first need to fund your account, which is also referred to as a wallet. You can fund your wallet with another cryptocurrency or a fiat currency. For the latter, you can use a debit/credit card or wire transfer, depending on the exchange.

You then open a “buy” order, which essentially means that you’re asking to buy a cryptocurrency. All sell and buy orders are registered in the order book, which lists how much of a cryptocurrency traders want to buy and sell in total, along with the prices they’re asking or looking for.

So, if there’s a seller who is offering the cryptocurrency at the price you want, then you will be able to make the purchase. Of course, if you set an unrealistic price, your buy request will not be filled.

 

Top Exchanges for Traders

Some of the best cryptocurrency exchanges for traders include Binance, OKEx, Coinbase, BitMEX, Kraken, Swapzone, ByBit, and FTX. Exocharts offers real-time data from the following exchanges:

BitMEX is a cryptocurrency and derivatives trading platform that offers up to 100x leverage. They promise quick execution and attractive fees. It is the largest bitcoin futures market in terms of volume traded in the world. At the beginning of 2021, the platform claims to have achieved a trading volume of $1 trillion over 365 days.

ByBit is operated by a Singapore-based trading platform that uses a pricing model based on maker fee and taker fee. They have a decent trading volume, as evidenced by the fact that they do $800 million per day across just four of their assets.

OKEx is a trading platform that allows you to trade 471 spot and futures markets, making it one of the biggest exchanges worldwide. In terms of trading volume, it is ranked 14th. According to the exchange, over 20 million traders from more than 200 countries trade using their platform.

FTX is a reputable cryptocurrency exchange specializing in futures, indices, derivatives and leveraged tokens. Margin trading is available. This platform has a trading volume of $2.73 billion per day. This exchanged is backed by Almada Research, one of the top providers of cryptocurrency liquidity that manages hundreds of millions of cryptocurrencies and other digital assets every day.

Binance Futures is an exchange that allows the use of an impressive range of cryptocurrencies as collateral. They offer two types of futures contracts, namely COIN-M Futures and USDⓈ-M Futures. As you might expect, Binance Futures’ parent company is Binance, one of the largest and most reputable crypto platforms globally. In May 2021, Binance achieved a trading volume of $2.46 trillion, making it the biggest platform in terms of volume traded in the world.

 

Fundamental Market Analysis

Fundamental analysis is a way traders can measure the value of the asset they want to trade by studying related financial and economic factors.

When conducting fundamental analysis, a trader will look at any macroeconomic or microeconomic factors that could affect the asset’s value.

Macroeconomic factors include the economic environment and interest rates, while microeconomic factors include aspects such as the profitability of a business and a company’s competitors.

The goal of fundamental analysis is to predict whether a security is trading at a fair price or if it’s under- or overvalued.

If the asset is undervalued, meaning that it is trading below what is deemed fair market value, it is considered a good buy opportunity. The assumption is the price will rise to reach or exceed fair market value.

 

Technical Market Analysis

Traders use technical analysis to identify and evaluate opportunities. Unlike fundamental analysis that focuses on macro- and micro-economic factors, technical analysis focuses on statistical trends that result from trading, like trading volume and price movement.

 

How Technical Analysis Works

Technical analysis is all about price and volume. Traders use various tools to examine how the supply and demand of a security impact price, volume, and volatility.

This form of analysis applies to any security with historical data, including stocks, cryptocurrencies, and commodities. However, while technical analysis applies to any security, it is far more prevalent in forex and crypto trading, as traders focus more on short-term price movements.

The core of technical analysis revolves around the idea that past price changes and trading activity provide valuable data that can help effectively predict future price movements. As a result, when used as part of an effective trading plan that includes a risk management strategy, technical analysis can help traders make a profit.

It should be noted that while some retail traders use only technical analysis, experienced traders use multiple forms of analysis when making trading decisions.

So, technical analysis involves using past data to predict the future, largely by studying how supply and demand affect the price of a security. While many traders use technical analysis mainly to examine price, some also use it to analyze other aspects of trading, such as open interest or trading volume.

Since its inception, experts have created numerous signals and patterns to improve their analysis and trading systems to help them profit from price movements. As a result, traders have access to a wide range of indicators of different types based on what they analyze. Some of these categories of indicators include:

-
Price trends

-
Chart patterns

-
Volume indicators

-
Momentum indicators

-
Support and resistance levels

 

Understanding the Guiding Principles of Technical Analysis

Charles Dow made two assumptions regarding technical analysis that still act as a framework today. Thus, according to Dow, a market is efficient and the value of a security reflects the variables that affect its price. Furthermore, price movements tend to form repeatable patterns and trends, even when the movement seems random.

Experts expanded on Dow’s work and, now, the following three assumptions are widely accepted:

-
A security’s price already reflects the effects of every factor that might affect it, including market sentiment. Therefore, the only thing a trader needs to do is analyze price movement, which is the result of supply and demand.

-
No matter how random price movements seem, they still form trends, regardless of the time frame. Most trading strategies that rely on technical analysis assume that price is less likely to move unpredictably than it is to continue in line with a historical trend.

-
History repeats itself, thanks in large part to market psychology. Technical analysts look at chart patterns to attempt to determine what market participants are feeling and how those emotions move price.

 

Limitations of Technical Analysis 

Some experts feel that historical data can’t provide them with actionable insights, which they claim proves technical analysis is ineffective. However, by the same logic, fundamental analysis is ineffective since it also uses historical data.

Another concern regarding technical analysis is that while history might repeat itself, it doesn’t do it exactly. Therefore, studying price patterns is a waste of time.

Finally, another perceived limitation of technical analysis is that it creates a self-fulfilling prophecy, which is the only reason it sometimes works.

Many traders use the same indicators and similar strategies, so, if their set-up shows them that price has hit a support level, they will buy. The more traders buy, the more price will increase, thereby creating a self-fulfilling prophecy.

All forms of analysis have some limitations, which is why expert traders use both fundamental and technical analysis and other resources.


---

## Chart Period Setup

<https://help.exocharts.com/hc/en-us/articles/4404917422225-Chart-Period-Setup>

Chart Period Setup

 

General Candle Settings

In Exocharts, you can configure your charts look back, period and type, from the toolbar by clicking on the area, as shown below.

The dropdown menu consists of three sections:

- Lookback – the amount of historical data to be shown on the chart

- Type – the type of chart you want to use (Ranged-based, time-based or quantity-based).

- Period – the rotational period for each candle (time for time-based charts, volume intervals for volume charts, etc.)

The Lookback and Period sections, feature presets you can use. You also have the option of entering custom figures in the appropriate input box.

When you click on the input box, you’ll see recommendations on Smart Inputs to make it easier to enter your desired value. For example, in the lookback input box, you’ll see you can enter 2y, which will show you two years of data prior to the date you are currently at. In the rotational period input box, you’ll find that you can enter 3M for 3,000,000 or 9.5k for 9,500.

Once you’ve entered a custom lookback or rotational period, it will be saved in the list of presets for feasible accessibility in the future.

Remove presets by clicking on the X icon that appears when you hover your cursor over the setting.

Changing the type and period of a chart, can be done by simply clicking on the desired setting. To change the lookback interval, click on the desired amount of historical data, then on the period of chart to load the data.

 

Note:

Some offset might occur in non-time-based charts due to gaps, slippage, and candle normalization. In other words, a 10-tick range candle might actually range up to 12 or 14 ticks between the high and the low.

Cryptocurrency markets have a relatively thin order book, which means that gaps between trades aren’t unusual. Exocharts fills these gaps in the same candle by registering 0 trades per cluster bar.

These offsets can also occur if you’ve set aggregated market orders as the data source. In this case, candles will be plotted as long as the trade is fully executed against the book, meaning that slippage has been included in the candle.

Candle normalization can also cause offsets. This option in Source settings is designed to reduce market noise. Therefore, if a candle is printing very quickly, Exocharts will continue to plot that candle for a set timeframe to reduce noise. This only applies to non-time-based charts.


---

## Chart window overview

<https://help.exocharts.com/hc/en-us/articles/360018308717-Chart-window-overview>

Chart window overview

1 - Tab name: shows selected pair symbol; Active Tab background colored in light grey color;

2 - New Tab open button;

3 - Templates menu: refers to templates management (Load, save, import and export);

4 - Chart settings: refers to exchange and pair selection menu;

5 - Candle settings: refers to the settings of the candle period, tick size, cluster mode, text mode, candle mode;

6 - Built-in indicators: refers to indicators selection Footprint bar statistics, Trades size, Delta bars, Open interest, Net Shorts, Net Longs;

7 - Drawing tools: refers to drawing tools selection Object tree, Line tool, Fibonacci tool, Linear Regression, Rectangle, Anchored vWap, Dynamic profile, Measure tool;

8 - Left toolbar plugins: refers to plugins selection Time Price Opportunity profile, Composite profile left and right, Markers;

9 - Addons menu: refers to the selection of the Value area, Point of control, Volume, Trades, Liquidations (Rekt), Candle statistics;

10 - Charts settings and mouse cursor hover information. First-row display charts settings information ( Exchange, pair, tick size, session, bar width calculation mode, bar width sensitivity, trades aggregation), the second-row displays information from mouse hovered object (Open, High, Close, Low, volume, delta, buys, sells);

11 - Chart window;

12 - Price axis;

13 -  Last trade price indicator;

14 - CPR display area. Please note CPL and CPR are the same tools, except CPR is displayed on the right side and CPL is displayed on the left side of the chart; 

15 - Built-in indicators display area;

16 -  Built-in indicators vertical measurement axis;

17 - Horizontal time axis;

18 -  Bottom toolbar:

          Reset: returns chart to default view [Key Z];

        Auto: Locks vertical dragging, keeps only horizontal dragging [Key X]. Auto-Off when the user uses the zoom feature;

        Lock: Locks the last candle to the right [Key C];

        Mouse scroll settings [Toggle Key V]:

              Zoom: Mouse scroll - Zoom, holding SHIFT - Pan, holding CTRL - vertical Zoom;

              Pan: Mouse scroll - horizontal Zoom, holding SHIFT - Pan, holding CTRL - vertical Zoom;

              Zoom time only: Mouse scroll - Pan, holding SHIFT - Zoom, holding CTRL - vertical Zoom.

 

How to Navigate

Scrolling - Scroll the chart left or right by positioning your cursor anywhere on the chart, holding down the left mouse button, and dragging right or left.

To scroll vertically, position your cursor on the chart, hold down the left mouse button, and drag it up or down.

Scaling and Zooming - Exocharts offers multiple zoom options. You can scale on the x-axis or horizontally, on the y axis or vertically, or both.

Scaling Vertically - To change vertical scaling, position your cursor over the price axis, hold down the left mouse button, and drag up or down.

Alternatively, position the cursor over the vertical price axis, and use the mouse wheel.

Scaling Horizontally - To change horizontal scaling, position your cursor over the time axis, hold down the right mouse button, and drag left or right.

Alternatively, position the cursor over the horizontal time axis, and use the mouse wheel.

Zooming In and Out - To zoom in or out (change both horizontal and vertical scaling), click the zoom button in the bottom right corner to show Zoom On.

Move your cursor onto the chart and use the mouse wheel.

Reset the Chart -To return the chart to the current bar and cancel any scaling, click on the Reset button on the bottom right.

Selecting the Data Source and Trading Instrument

Click on the Ticker button to expand the menu.

Select the exchange that Exocharts will source data from and the trading instrument of your choice.

Choosing the Type of Chart

To change the type of chart, click on the Rotation Period arrow to expand the menu.

Click on the chart type of your choice to load.

Modify Tick per Bar Multiplier

To modify the tick per bar multiplier, click the up or down arrows.


---

## Main Settings

<https://help.exocharts.com/hc/en-us/articles/360018446418-Main-Settings>

TPO main settings

Main TPO settings to set up sessions and basic view options.

1 - Enable TPO (Time price opportunity): on/off TPO profiles. It duplicates with the quick access menu 'Enable TPO' and the same function repeats by selecting 'TPO' on the left toolbar;

2 - TPO split mode:

         Split by Session - change TPO profile per session split period, every new TPO profile will be built with every new session. By default UTC session 24 hour period is defined; 

         Split by UTC+00 - change TPO profile split period starting from UTC 00:00 till the next UTC 00:00. The TPO profile time period is 24 hours;

         Split by Week - change TPO profile split by week, from Monday UTC 00:00 till Sunday UTC 24:00. The TPO profile time period is 7 days;

         Split by Month - change TPO profile split by month, from the first day of the month UTC 00:00 till the last day of the month UTC 24:00. The TPO profile time period is from 28 to 31 days, depending on the month length;

3 - Min. bar height to show letters: defines minimum bar height to display TPO letters, min - 1, max - 100;

4 - TPO bold letters: on/off TPO letters bolding;

5 - Animate life of last profile: animates last and present profile building by dragging the chart;

6 - Expand text: expands TPO letters horizontally by the timetable. The time frame depends on the chosen candle period, the feature is duplicated in the quick access menu;

7 - Expand clusters: expands clusters horizontally by the timeline. Cluster size depends on the selected candle period, the feature is duplicated in the quick access menu;

8 - Show session names: on/off session name display in the TPO profile title;

9 - Look-back sessions for naked POC/IB/VA: defines the calculation period for naked: point of control, volume area and initial balance. The function is valid if the respective naked POC/IB/VA option is enabled;

10 - Profile open arrow / cluster: on/off the TPO profile open arrow marker / on/off the TPO profile open cluster coloring / defines the open cluster color;

11 - Profile close arrow /cluster: on/off the TPO profile close arrow marker / on/off the TPO profile close cluster coloring / defines the open cluster color;


---

## Account Setup

<https://help.exocharts.com/hc/en-us/articles/42901234802321-Account-Setup>

Creating an API key

Before adding an API key to Exocharts Desktop, you must first create it on your selected exchange.

Below is a list of currently supported exchanges, along with step-by-step instructions on how to create an API key for each of them.

Creating a Bybit API Key

You can generate a Bybit API key as follows:

- Bybit → API Management

- Create New Key → System-generated API keys

- API Key Name → Any descriptive name (for example: Exocharts Trading)

- Permissions → Read-Write

- IP Restriction → Disabled

- Account Type → Unified Trading (automatically enables Orders, Positions, USDC Derivatives Trading, and Trade)

IP restriction may be enabled if you have a static IP address and do not expect it to change. Please note that most residential and VPN IP addresses change frequently and may cause connection issues.

This is the recommended configuration:

Adding Your API Key to Exocharts Desktop

* This feature is available only in the Exocharts Desktop application.

- To add your API key, navigate to: Top left corner → Settings → Connection Manager

 

- Select your exchange, enter an account name, and input your API key credentials.

 

- Once complete, click Save at the bottom of the window.
The API key will then be available for selection in the trading sidebar under Order Form.


---

## Open Interest

<https://help.exocharts.com/hc/en-us/articles/19451528835601-Open-Interest>

Open Interest

a detailed thread 🧵 pic.twitter.com/dKaUVisktL

— Luckshury (@Luckshuryy) September 12, 2023


---

## TSize VWAP setting

<https://help.exocharts.com/hc/en-us/articles/5821609763729-TSize-VWAP-setting>

The TSize VWAP functions so you can segregate dominating market orders to construct a VWAP on your choice of trade size. The settings for the TSize VWAP levels regarding numerical values can be changed via altering the statistical values on the TSize indicator.

1.-  TSize 1: Select immediate box to construct a VWAP based on the trade size, lower than the pre-entered number (<24k) . Select box beside to change the colour of this VWAP. Adjust the numerical box furthest to the right to alter the width of the selected TSize VWAP.

2.-  TSize 2: Select immediate box to construct a VWAP based on the trade size, of the pre-entered number (24k). Select box beside to change the colour of this VWAP. Adjust the numerical box furthest to the right to alter the width of the selected TSize VWAP.

3-  TSize 3: Select immediate box to construct a VWAP based on the trade size, of the pre-entered number (47k). Select box beside to change the colour of this VWAP. Adjust the numerical box furthest to the right to alter the width of the selected TSize VWAP.

4.-  TSize 4: Select immediate box to construct a VWAP based on the trade size, of the pre-entered number (83k). Select box beside to change the colour of this VWAP. Adjust the numerical box furthest to the right to alter the width of the selected TSize VWAP.

5.-  TSize 5: Select immediate box to construct a VWAP based on the trade size, of the pre-entered number (148k). Select box beside to change the colour of this VWAP. Adjust the numerical box furthest to the right to alter the width of the selected TSize VWAP.

6.-  TSize 6: Select immediate box to construct a VWAP based on the trade size, of the pre-entered number (277k). Select box beside to change the colour of this VWAP. Adjust the numerical box furthest to the right to alter the width of the selected TSize VWAP.

7.-  TSize 7: Select immediate box to construct a VWAP based on the trade size, of the pre-entered number (>277k). Select box beside to change the colour of this VWAP. Adjust the numerical box furthest to the right to alter the width of the selected TSize VWAP.

8.- TSize dash custom: When selected, alters the aesthetic of all TSize VWAP's enabled. 

Defined: Permits you to access a variety of TSize VWAP aesthetics.

9. Reset default: Resets any adjusted TSize VWAP settings to the originating default settings.


---

## Learning space

<https://help.exocharts.com/hc/en-us/articles/5760381222161-Learning-space>

In this section, we publish short descriptions and links to trading courses based on the Exocharts software or complementary to each other.

Trading Riot

The purpose of this website is to publish content about trading and market research.

Most of the discussion will be around Futures trading in cryptocurrency and legacy markets.

I set up this website as a personal blog covering different trading strategies and techniques. I use the same system across all markets, trading Crypto, CME, and Eurex products.

I use Volume and Market profiling methods with Orderflow and different price action patterns to capture intraday/intraweek moves in my trading.

 

ChartChampions

Chart Champions built the bridge between the demand for "know-how" on trading the markets and how to apply it independently. For decades, people were left in the dark or presented with overwhelming definitions of what it meant to be a trader in the financial markets. Then Bitcoin emerged, along with a complicated explanation of its own. Today Chart Champions is brought to you by a team of experts with experience in both the stock market and the Bitcoin market.

 

Toros Crypto

Toros Crypto was founded with the belief that anyone can become a successful trader and investor if they can learn the critical aspects of technical analysis and apply them with sensible trading, sound risk management, and defined risk. Do you want to improve your trading skills to win more trades and make more money? Then Toros Crypto is the place for you!

 

Crypto wizards

On the internet, you will find a lot of trading groups and communities, so why choose us?

We are focused on providing the best, most cutting-edge trading education. Our learning section will explain the fundamentals right up to the most advanced techniques and strategies.

Much of the learning material is based on price action, volume, and footprint charting and is at a completely different level compared to standard retail trading. We are a small community, so we can guarantee you a personal approach.

 

TradeWizards

Exocharts Course in german language by TradeWizards.

Krypto Trading für Anfänger und Fortgeschrittene

Noch nicht profitabel? Sie wünschen sich einen Mentor?

Der Schritt für Schritt Krypto-Trading Kurs mit einem Discord Live Chat und 1:1 Mentoring.

Erlernen Sie ein Trading System mit hoher Winrate, um ein profitabler Trader zu werden.

 

TRADEDEVILS

Through market insight, education, community, and hands-on support, our goal is to help you become the trader you want. LEARN TO BECOME THE TRADER THAT YOU WANT TO BE. We know what it's like to take our first step in the markets, and we understand how difficult it can be to get it right. Learn why thousands of people from across the globe come to TradeDevils to learn to be better traders. The Belt System teaches you the theory, covering everything from simple concepts to an in-depth discovery of the Elliott Wave, algorithmic trading, and market geometry. It will show you how to use these ideas to trade effectively across the markets of your choice.

 

Oasis Trading Group

My name is DejaBrew. I am the Oasis Trading Group co-founder, a growing community of new and experienced traders where we all come together to improve our trading abilities. I have created a trading course, trading indicators, and a crypto coin scanner to help traders excel and gain an edge on the market. I embarked on a journey to provide value to traders through education and trading tools that will allow them to achieve their advantage. Remember, Trade to Trade Well, Not to Make Money. Always manage your risk and have fun.

 

Bitcoin Heroes

My name is Cibi. I have been trading for 6 years. I've been consistently profitable for the past 2 years, 80% win ratio and making around 500-1000$ per day trading bitcoin and Ethereum. I am mainly trading bitcoin and Ethereum as they offer daily trades in all time zones. Why? They are the most volatile assets in the world with huge volumes, and they have the best order flow and respect for technical levels. I believe you don't need to trade any other asset class, and you should master one instead of being average on multiple.
Bram is also a key teacher here, he helped with the group as no one else, and he is well educated, a respected trader and the main Coach here. We are running our group in a friendly spirit, as a family with a personal touch. You will become a profitable trader here, and we do not doubt it.

 

Mooncharts

” It all started when some people asked me to create a discord server in 2019 to present my personal technical analysis. With my very successful TA’s and predictions, after 2 years of creating a friendly and professional community and meeting awesome and really cool people from all around the world, in April 2021, I decided to change the features and create MOONCHARTS with a Youtube channel, social media, more features, better content to learn,… because I noticed that many people, unfortunately, misuse Elliott Waves and say it doesn’t work, it is bad,….. This gives very bad publicity for one of the best technical analyses in the world where you can predict the next moves, tops, and bottoms… and this is also what I want to change in people’s minds.
Today, I am really proud of what MOONCHARTS is and for me,
this is just the beginning. I’m looking forward to creating a bigger community
where we can all learn Elliott Waves the right way and become successful in
trading. There is a long way to learn and become profitable in trading, but
everything is possible if you put hard work into it.
I love teaching people about Elliott Waves, and it’s such a beautiful, strong, and powerful emotion to see people become independent and profitable in trading. “


---

## DOM & Tape window overview

<https://help.exocharts.com/hc/en-us/articles/4414868116369-DOM-Tape-window-overview>

DOM & Tape window overview

DOM and Tape menu:

1 - Templates menu: refers to templates management;

2 -  Exchange & pair menu: refers to exchanges and pairs selection;

3 - Period menu: refers to P-Profile period type and duration;

4 - Tick size: refers to DOM tick size setup;

5 - Autocenter: enables or disables DOM auto-centering to the last traded price. The function trigger levels marked on the price column as white lines;

6 - Center: this will allow manually center last traded price on the B-A profile column;

DOM and Tape settings:

7 - Settings: opens DOM and TAPE settings menu;

8 - Light/Dark: theme switching button, changes apply only to DOM & TAPE window;

DOM and Tape main window:

9 - DOM and TAPE columns: 

          P-Profile column: display volume profile of the selected period;

          Stack (Bid & Ask) column: shows stacked and pulled Bids & Asks delta. A positive number means more Bids or Asks stacked than pulled, and vice versa. Cell shading level depends on the delta size; 

          Bid column: shows current Bids from the order book. Cell shading level depends on the Bid volume size; 

          Sell column: shows recent trades actively sold from Ask to Bid. The default cell reset time is 5 seconds (traded volume collection time);

          Buy column: shows recent trades actively bought from Bid to Ask. The default cell reset time is 5 seconds (traded volume collection time);

          Ask column: shows current Asks on the order book. Cell shading level depends on the Ask volume size; 

          Bid-Ask profile column: shows the same values as the Sell and Buy columns, except the auto-center function does not impact them. The last price centering could be done only by the Center button; Within B-A column real-time candle frame is drawn.

          Price column: shows DOM price axis. White line markers indicate auto-center function activation levels;

          Timeline column: shows a timeline of the trades;

          Price column: shows price levels of the trades;

          Size column: shows volume per trade;

          NL-NS column: shows Net Long and Net Short changes. Incoming Longs colored in green color, Shorts in red color, Outgoing Longs and Shorts colored in grey color;

10 - Open/Close: shows open and close price levels of the volume profile period;

11 - Scalping levels: shows every 0,5% price range from the last trade price;

12 - Auto-center level line: updaters automatically when reaches auto-center triggers if AC function selected;

13 - POC and vWap markers: show Point of control and vWap levels of the volume profile;

14 -  Volume profile summary: shows the outline of the selected period, running time, total volume, Delta volume, and current date;

15/19 - Bids or Ask stack summary: shows total stacked Bids or Asks delta volume. Value calculated according to Pull-Stack --> Max. rows settings;

16/18 - Bids or Ask summary: shows total Bids or Asks volume. Value calculated according to Main settings --> Max. rows settings;

17 - Trades multimeter: it consists of two cells, the right cell refers to active sales, left cell refers to active buyers. Every cell has 3 horizontal bars, top bara refers to trades activity, the middle bar refers to Bids and Asks volume, and the bottom bar refers to  pull-stack delta volume;

20/21 - Sell and buy summary: shows the total volume of buys and sells over the period;

22 - Session info: shows current session details.


---

## Account settings

<https://help.exocharts.com/hc/en-us/articles/4414085164561-Account-settings>

Profile settings

The desktop user profile is linked to the Exocharts web profile. It can be accessed via the Help menu:

Alternatively, user profile menu is accessible directly from the Exocharts web platform:

Top toolbar menu:

1 - Link to FAQ and User guide as well as a roadmap for Exocharts future plans,

2 - Back to Footprint chart,

3 - Link to download the Desktop Pro information page,

4 - Link to profile main page,

5 - Contact support form,

6 - Log out of your current device,

7 - Log out all devices.

 

Details:

1-2 - Software information,

3-7- User information,

8-11 - Available features information,

12 - Log Out.

 

Payments:

 1 - Web subscription plan selection options,

2 - Active plan information,

3 - Available subscription plans comparison.

 

Desktop Pro:

1 - Desktop software token key,

2 - Desktop software download links section,

3 - Desktop software minimum system requirements list.

 

Other settings:

1 - Saved screenshots page,

2 - Account deletion page,

3 - Links to FAQ, User manual, and Roadmap,

4 - Links to the community pages (discord, Twitter, Youtube, etc.).


---

## How do I stop my subscription and payments?

<https://help.exocharts.com/hc/en-us/articles/4409288304913-How-do-I-stop-my-subscription-and-payments>

How do I stop my subscription and payments?

 

As of May 1st, our payment system has transitioned from Pay As You Go to a subscription-based model. This includes a new subscription option for Desktop Pro.

If you would like to cancel your auto-subscription, please notify our support team through the link provided below: Exocharts support.


---

## I can't find drawing tools on the web version.

<https://help.exocharts.com/hc/en-us/articles/4409276623121-I-can-t-find-drawing-tools-on-the-web-version>

I can't find drawing tools on the web version.

 

The web version of Exocharts does not currently have any drawing tools.

Drawing tools are only available on the Exocharts Desktop pro version.


---

## What are the limitations of the trial plan?

<https://help.exocharts.com/hc/en-us/articles/4408996438545-What-are-the-limitations-of-the-trial-plan>

What are the limitations of the trial plan?

 

After initially registering with Exocharts.com, you will become a trial user. The trial time is unlimited and activates when premium time ends.

Plan comparison

 
Free public
Trial
Premium
Pro

Platform
Web
Web
Web
Win/Mac

Candle types
All
All
All
+Custom

Trading
No
No
No
Yes (under development)

Minimum candle time frame
1 day
1 day (exception: Bitmex XBT and ETH pairs, min 4h time frame allowed)
30 sec
1 sec

Live charts
0
1
10
Unlimited

Historic data
24h delay
Trial
Limited
Unlimited

Live data
No
Yes
Yes
Yes

Advanced Plugins (TPO, TSize, OI, Rekt, NL, NS, CPL)
Yes
Yes
Yes
Yes

Advanced DOM/Tape (+aggr)
No
No
No
Yes

Trader widgets (TimeLane, Funding, Stats...)
No
No
No
Yes (under development)

Price 1 month
 
 
28EUR + VAT
TBA

Price 3 months
 
 
75EUR (with 10% discount) + VAT
TBA

Price 6 months
 
 
142EUR (with 15% discount) + VAT
TBA


---

## Show Volume

<https://help.exocharts.com/hc/en-us/articles/4408860324113-Show-Volume>

Show Volume:

The "Show Volume"  toolbar plug-in can be accessed by selecting the following icon on the left side of your charts screen:

Show Volume- Enabling this feature displays a bar chart on the x-axis of your charts screen, where it size is dependent on the amount of volume per candle (time-frames are interchangeable).

 

Volume Settings... - Select this link to redirect you to the volume chart settings where further settings are applicable, such as volume height.


---

## Rectangle settings

<https://help.exocharts.com/hc/en-us/articles/4408777684113-Rectangle-settings>

Rectangle settings

The rectangle tool draws the rectangle on the chart. The tool is commonly used to select specific chart areas. Rectangle tool has 3 prebuilt presets: green zone, red zone dashed blue.

1 - Color / Bg. / Width: changes line color / enables background color and changes background color / sets border line width, min - 1, max - 20;

2 - Dash custom / defined: changes line setting. When the checkbox is selected, dashing line frequency settings appear (min - 0, max - 50), when the checkbox is unselected, a predefined line selection option appears;

3 - Lock: locks rectangle on the chart;

Bottom panel:

4 - Save: saves changes under present preset;

5 - Save New: duplicates preset and saves changes as a new preset;

6 - Set Default: sets as default preset, every new rectangle will be loaded under this preset;

7 - Reset: resets preset to default values;

8 - Remove: deletes preset unrecoverably.


---

## Other settings

<https://help.exocharts.com/hc/en-us/articles/4408314799377-Other-settings>

Other settings

1 - Show last value: displays last value marker on the right side of the screen on vertical axis;

2 - Shoe zero line  / dashed: on/off zero line, changes color, on/off dashed line;

3 - Show grid X / Y: on/off horizontal and vertical grid lines;

4 - Show session marks: displays session marks in OI window;

5 - Indicator Height: changes OI indicator window height, min - 30, max - 300.

6 - Show title background: display OI indicator title background, top left of the window.


---

## Other settings

<https://help.exocharts.com/hc/en-us/articles/4408306451217-Other-settings>

Other settings

1 - Show last value: displays last value marker on the right side of the screen on vertical axis;

2 - Show grid X / Y: on/off horizontal and vertical grid lines;

3 - Show session marks: displays session marks in OI window;

4 - Indicator Height: changes OI indicator window height, min - 30, max - 300.

5 - Show title background: display OI indicator title background, top left of the window.


---

## Other settings

<https://help.exocharts.com/hc/en-us/articles/4408306419217-Other-settings>

Other settings

1 - Show last value: show last value as the marker, horizontal line on the vertical axis;

2 - Show zero line / dashed: changes zero view, first from the left checkbox on/off zero line, middle box changes zero line color, last check box on/off zero line dashing;

3 - Show grid X / Y: on/off zero grid, X and Y grid lines could switched on or off separately.

4 - Show session marks: on/off session marks on DBars window;

5 - Indicator Height: changes Dbars window height, min -30, max - 300;

6 - Show title background: on/off DBars title background.


---

## Other settings

<https://help.exocharts.com/hc/en-us/articles/4408314611089-Other-settings>

TSize settings

Trade size bar displays dominating trades per candle, divided by their size. By default all trades divided to 7 predefined and stomizable levels. Each bar colored in red or blue by default, read - sell orders dominating, blue - buy orders dominating, colors are customizable under settings.

1 - Color sensitivity: changes background color sensitivity, for buy and sell orders. Min - 1 value, max - 100 value;

2 - Show bar min. volume (...) - hides bars less than defined value. Zero value - no bars hidden;

3 - Show text min. volume (...) - hides numbers les than defined value. Zero value - no bars hidden;

4 - Delta mode: divides  bar into two columns, the left side displays dominating sell orders, the right side displays dominating buy orders;

5 - Shade / Tin: changes mixture of the background color, Tint - increase color lightness, Shade - increase color darkness;

6 - Fade clusters: fading cluster color to background color;

7 - Sell (bids hit) / Buys (asks taken) color: changes clusters foreground color, for the sell and bids separately for each type;

8 - Background / Border color: changes TSize background and borders colors;

9 - Show title background: Shows or hides TSize title background on the top left corner.


---

## Delta row settings

<https://help.exocharts.com/hc/en-us/articles/4408314426257-Delta-row-settings>

Delta row settings

Delta row display difference in volume traded, actively bought and sold. If the represented number is positive (by default displayed in green background color) it means more contracts are actively bought, and vice versa, if negative number displayed (by default displayed in red background color) it means more contract has been actively sold.

1 - Row type: Delta (preselected)

2 - Delta source:

          Candle delta - whole candle delta volume calculated;

         TSize 7 delta - trades over 6000 contracts delta volume distinguished;

         TSize 6 delta - trades between 5000 - 6000 contracts delta volume distinguished;

         TSize 5 delta - trades between 4000 - 5000 contracts delta volume distinguished;

         TSize 4 delta - trades between 3000 - 4000 contracts delta volume distinguished;

         TSize 3 delta - trades between 2000 - 3000 contracts delta volume distinguished;

         TSize 2 delta - trades between 1000 - 2000 contracts delta volume distinguished;

         TSize 1 delta - trades less than 1000 contracts delta volume distinguished;

3 - Delta background color +/-: changes volume delta row background color;

4 - Color grade steps: changes background color grading steps, min - 2, max - 100;

5 - Color grade stop %: changes minimum density of the background color, the bigger the value, the less density range is taken, min - 10, max - 100;

6 - Fade text: changes grading target, instead of cell background faded, the text is faded. When option selected, additional checkbox appears, where text background color could be changed;

7 - Short numbers: shortens long numbers to millions expression;

8 - Show as %: converts numbers to percentage expression;

9 - Inverse color fading: inverting color fading either the text, or background color if "Faded text" color box is unselected;  

10 - Delete row: deletes the present row;

11 - + Add row: ads new row below the present row;

12 - + Clone row: duplicates the present row below.


---

## Developing day settings

<https://help.exocharts.com/hc/en-us/articles/4408172649361-Developing-day-settings>

Developing day settings:

In order to see what the following rows and columns of adjustable boxes represent please head to the prior article on "Last Price Settings".

1. Enable developing day - 

Enable the developing day setting to show markers that are related to the current days levels. Altering the colour of the box on its left, will in turn change the colour of all of your developing day markers.

2. Extend Left - 

Enabling this setting stretches all developing day markers to the far left hand side of your charts screen.

3. dOpen - 

Enable this auto-marker to display the location of the current days candle open on your chart.

4. dHigh - 

Enable this setting to display the location of the current days highest price level.

5. dLow - 

Enable this setting to display the location of the current days lowest price level.

6. dEQ - 

Enable this setting to display the location of the current days equilibrium (equilibrium being the 50% of the current days fluctuation).

7. dPOC - 

Enable this setting to display the current days POC (POC being the Point of Control where the most volume during the day has been). (based off tick setting) 

8. dVAH - 

Enable this setting to display the VAH of the current days range. (based off tick setting) 

9. dVAL - 

Enable this setting to display the VAL of the current days range. (based off tick setting) 

10. Show Lines / Dashed - 

Enable the box on the left to enable all the developing days auto-markers to have horizontal lines protruding from them in a horizontal manner.  Enable the box on the right, in order to  make the lines appear as dashed lines. 

11. Show Labels / Bordered - 

Enable the box on the left to have labels on each of your developing day auto-markers based on their heading (i.e. dLow). Enable the box on the right to create a border on the enabled labels. 

12. Show Prices / Bordered - 

Enable the box on the right to display a highlighted box which indicates the precise price that each developing day auto-marker lies at. 

13. Daily tick * (sync with chart) - 

Enable this setting to synchronise the ticks for the developing day auto-markers with the tick used for your chart. 

14. Daily Tick * - 

Alter the numerical value of this setting in order to adjust the ticks used to calculate the developing days auto-markers. 

15. Use Raw POC - 

Enable this setting to base your developing days POC off the standard 1 tick (raw) value.

 

 

 

 

 

 

 

Daily Tick * -

 

Show lines / Price labels -

 

Extend lines / Dashed lines -


---

## Cluster mode settings

<https://help.exocharts.com/hc/en-us/articles/4408067779473-Cluster-mode-settings>

Cluster mode settings:

Cluster mode settings can be found via the following: 

> Right - click on your charts screen that you would like to change.

> Select "Chart Settings".

> Select the "Cluster mode" category on the left hand side.

. Cluster mode:

         Void  - Select the void option to relay no clusters within each candle, albeit the text type selected is still displayed.         

       

 Volume profile - Selecting the volume profile cluster mode relays a profile of the distribution of volume within each candle at different price levels, based on your charts tick size.

   

     Delta profile - Select the Delta profile cluster mode to relay a profile of the distribution of delta within each candle at different price levels based on your charts tick size.

     

   Bid-Ask profile -  Selecting the bid-ask profile cluster mode relays a distribution similar to that of the volume profile however at each price level the volume is divided into the number of bids and number of asks.

   

     Volume cluster - Select the Volume cluster, cluster mode to relay clusters (based on tick size) that unlike the profile modes that use the size of the profile bar to determine the amount of volume, clusters use colour gradients to create a density that determines the amount of volume at each level. This applies to the remaining clusters as well. 

     

   Delta cluster - Select the delta cluster mode to relay clusters that displays the amount of delta at each price level (based on tick size), dependent on the colour gradient used.

       

 Delta Ladder - Select the delta ladder cluster mode to relay clusters that display the delta at each level that is divided into asks and bids, hence becomes laddered.

         

Delta ladder profile - Select the delta ladder profile, to display the delta ladder, however the size of each profile bar differs to indicate the amount of delta at each ladder,.

 

. Bar width calculation:

         Adaptive - The size of each profile bar is adapted to the charts environment.

         Current rotation - The size of each profile bar is relevant to the size of the profile bars within its candle.

         Fixed volume - The size of each profile bar is fixed and its size is related to the given value.

 

. Delta cluster/ladder shade mode:

         Volume based - colour shading of each cluster is based on the volume of the cluster.

         Delta based - colour shading of each cluster is based on the delta of the cluster. 

 

.Volume cluster shade calculation:

         Adaptive - Volume cluster shades are based of the volume cluster size of the candles within its surroundings (other candles on your charts screen).

 

         Current rotation -The shade of each volume cluster is based on the clusters within the same candle (candle with most volume = highest gradient shade, cluster with least amount of volume = lowest gradient shade).

 

         Fixed volume - The shade of each volume cluster is based off a numerical value given to by the user. 

 

.Bar width sensitivity -

This setting can be adjusted for any cluster mode that utilises a profile. Altering the integer value of this box adjusts the sensitivity for each profiles bar. The higher the value of the configuration, the less sensitive the bars become and vice versa.

 

.Bar fixed volume for max (...) - 

This setting can be adjusted for any cluster mode that uses a volume based calculation, with a volume cluster shade calculation set at fixed volume. Altering the integer value of this box adjust the maximum shade of colouring to volume clusters with the set number and above.

 

.Delta cluster/ladder fade -

Enable this setting for the delta colour shading to be faded across every candle where the highest colour gradient is at the area with greatest delta and fades outwards from this area.

 

.Volume cluster tint steps -

Alter the integer value of this setting to adjust the amount of colour shading steps from the max colour gradient and the lowest.

 

.Volume cluster tint stop % -

Adjust the percentage value of this setting to adjust the percentage of the maximum gradient colour will be shown.


---

## Tick size overview

<https://help.exocharts.com/hc/en-us/articles/4406165694993-Tick-size-overview>

Tick size overview

Definition:

Tick size is the minimum price change between the different bid and offer prices of an asset traded on an exchange platform. In other words, it is the minimum increment in which prices can change. Tick sizes are defined by the exchange and vary depending on the size of the financial instrument.

1 - Tick Size view settings: aggregates candles by the settled tick size;

2 - Exchange tick size: shows minimum quoting and trading amount available on a pair.


---

## Delta Profile

<https://help.exocharts.com/hc/en-us/articles/4406165306641-Delta-Profile>

Delta Profile

 

The Delta Profile cluster displays the difference between the volume bought and the volume sold at each price point within a candle as a distributional spread of your candles rotation period chosen. In this profile below, you will see a statistical distribution of the Delta figures at every price level.

 

Detailed Delta information is important because it helps you determine how strong a trend is using volume. For example, if the price is rising, you would want to see strong, positive Delta which indicates a lot of interest on the buy-side to sustain the continuing rise.

The higher the Delta, the more aggressive buyers are entering the market with long orders, that typically concludes in a continuation of price trend.

Sometimes, Delta will be close to zero, which indicates a relatively equal amount of selling and buying, hence reduced market movement.

For more in depth information, in Exocharts you can activate the different text options. As with the Volume Profile Cluster, you can also activate Imbalances. You also have the option of modifying how you view each candle to make it easier to see the data.

Once again, you can also adjust tick size to eliminate noise. Generally, a tick size of 1 will be very noisy as it will show you price action at every tick point.


---

## Range-Based Charts

<https://help.exocharts.com/hc/en-us/articles/4406163805969-Range-Based-Charts>

Range-Based Charts

 

Point and Figure Charts (P&F or Reversal)

Order flow analysis uses an adapted version of the traditional Point and Figure chart.

What Is a Classic Point and Figure Chart?

The traditional P&F chart doesn’t use candlesticks. Instead, you will see two columns of Xs and Os stacking on top of each other, with each representing a specific amount of price movement. Thus, Xs show upward price movement, and Os reflect downward price movement.

The set amount of movement for each X and O is referred to as box size. You can set the box size according to your preferences and trading strategy. 

So, if you set your box size to 10 ticks, an X or O would form for every 10 ticks, depending on the direction in which price moved.

P&F charts are also referred to as reversal charts because a new column of Xs and Os will only form when price reverses by the amount you’ve set. Typically, this is three times the box size, but it can differ.

You can learn more about P&F charts by visiting Investopedia.

How Does a P&F Chart Work in Exocharts?

Order flow analysis borrows only two of the most effective concepts from traditional P&F charts:

- Each column (or candle) follows the trend of the market

- A new column is formed only upon a reversal of the trend.

In Exocharts, the P&F chart consists of reversal and trending candlesticks, which essentially means that every candle indicates that the trend reversed by a set number of ticks. Therefore, a new candle is only created when trend reverses.

A reversal candlestick is a candle where price reversed for the set number of ticks and continued to go in that direction. So, if price was going up, then went down by the specified number of ticks, a new candle would be created. If price continued going down, then it becomes a reversal candle.

A trending candle is one where price is moving in the same direction as the one before it. So, from our previous example, if the price stopped going down and started moving back up, then you’d have a trending candle.

A new P&F candlestick is created as follows:

- Determine the previous candle type.

- For a green candle, look for a reversal from the current candle’s low or bottom.

- For a red candle, look for a reversal from the current candle’s high or top.

Let’s say that you set your reversal at 30 ticks. If your current candle is green and price moves down 30 ticks under the low, a new candle will form. It will become a reversal candle if price continues to decline. However, if price moves back up (and continues to do so), it becomes a trending candle.

Note that if a reversal doesn’t occur, the same trending candle would continue to build indefinitely. A new candle will only be created when price reverses by the amount you set.

A P&F chart will let you see where the market is trending but also when a reversal might be imminent. In other words, you can stay in a winning trade longer to increase your gains but also get out of a losing trade faster.

For example, let’s say that you’re trading XBTUSD and your stop-loss is 500 ticks. You can set your reversal amount at 500 ticks, meaning that a new candle will only form when price has reversed by 500 ticks.

So, if you opened a trade when a new candle formed, you can consider closing out your trade as soon as another candle starts being plotted, which means price retraced by 500 ticks. This indicates that there is a lot of strength on the opposite side of your trade. You can conduct further analysis into what is occurring in the market with our other tools.

Exocharts P&F Box Size

Exocharts follows the best practices of order flow trading. Therefore, to make the process of setting up your P&F charts as simple as possible, box size has been synchronized with Tick Size, which represents the minimum price increment as dictated by the exchange.

So, in Exocharts, you can change box size, which will always be 1 tick. Instead, you just set the size of the reversal necessary for price to move to form a new candle.

Why Are Exocharts P&F Charts Different from Charts from Sierra, ATAS, and Other Platforms?

P&F candlesticks are calculated based on the prior candle’s closing price, meaning historical data will change how a chart looks. For example, if Exocharts started plotting P&F candles on the 1st of January 2021 and Sierracharts started plotting candles a month later, the results would look different, even with the same settings.

Furthermore, platforms use different approaches and algorithms to select the data that will be used for the first candle and determine whether it’s a trending or reversal candle. Exocharts, for example, relies on the first two tick levels to determine the type of the first candle.

Another point of difference lies in how the different platforms collect data. Interference can occur when data are being collected from the exchanges, such as disconnects, stream disruptions, server maintenance, and more. During these events, data collection will stop for seconds or minutes, once again leading to P&F charts that don’t match exactly.

Yet another factor that will affect a P&F chart is the period calculation. Please use Sierra’s Reversal Bar period type if you want to match charts between Exocharts and Sierracharts. Exochart’s P&F chart at 10 ticks is the equivalent of Sierra’s Reversal Bar 10-1.

 

Trend Reversal Charts

Trend Reversal (TRev) charts are similar to P&F charts in that TRev candlesticks are plotted according to the distance price moves.

However, in a P&F chart, one candle shows you a whole trend until price reversed. Conversely, a TRev chart contains multiple candles depicting a continuing trend. This is because in TRev charts, new candles form every time price moves in any direction for a set number of ticks.

Like with P&F charts, TRev charts contain reversal and trending candles. Reversal candles are formed the same ways as in a P&F chart, meaning that a new candle forms when price reverses by a set number of ticks to the previous candle.

Unlike with P&F charts, though, a new trending candle will form every time price continues in the same direction for a set number of ticks. With TRev charts, you set the reversal size and the continuing trend size. Normally, the trending size tends to be 1.68 times the reversal size.

Let’s say you set your reversal size at 500 ticks, then your trending size would be 840. If price is moving up and then reverses, going by 500 ticks, a new TRev reversal candle will be plotted. However, if price continues to move up, after 840 ticks, a new TRev trending candle will form.

When you look at a TRev chart, you’ll notice that the candles only have wicks on one side, namely the opening side. This is because of how TRev candles work.

Let’s take a green candle as an example. In a time-based green candle, an open-side wick means that price dropped below the open, while a close-side wick means price rose above the close.

With a TRev green candle, a wick can form on the open side because it means that price didn’t drop the 500 ticks (or whatever tick range you set) necessary to form a new reversal candle.

However, a close-side wick cannot form because the candle only closes once price has moved 840 ticks from the open. The price cannot move say 900 ticks within the same candle and come back down because, at 840 ticks, a new trending candle will form.

In Exocharts, you can choose different TRev charts based on the reversal and trending tick ranges.

In the menu, the first number represents the trending size, or the number of ticks price must move in the same direction to form a new trending candle. The second number represents the reversal size, or the number of ticks price must move in the opposite direction to form a new reversal candle.

You can modify the rotational period of a TRev candle either by selecting one of the presets or manually entering the ranges of your choice.

Benefits of TRev Charts

Like P&F charts, TRev charts make it easy for traders to see where price ranges for a significant amount of time. In other words, they eliminate the noise of minor price movements, thereby making trends and reversals more apparent.

When you get the group of reversal candles following one another, and shows a choppy area in the market, implying absorption or distribution. As a result, you can more clearly identify support and resistance areas on a TRev chart.

Note: Absorption refers to the price levels where a significant volume of an asset is traded, both on the buy and the sell side, without the price making substantial movement. Essentially, it’s where all the market participants meet and carry out most of their trading without affecting the market, leading to happy sellers and buyers.

 

Range Charts

Range candles are plotted using a single variable, namely price. As a result, range charts allow traders to see and use volatility differently from traditional time-based charts.

On a time-based chart, a candle will show price movement for a specific period of time. Thus, a one-hour candle will show price activity throughout that hour. This means a time-based chart will always contain the same number of candles for every session, week, or year, independent of other factors such as volume or volatility.

On a range chart, the number of candles plotted throughout the trading session will differ. More candles will be printed when there’s a lot of volatility in the market, whereas you’ll see fewer candles in times of low volatility.

How many range candles are drawn on a chart during the trading session will also be dictated by the asset you are trading and the price range you specified for each candle.

Range candles must fulfill three rules:

- The low to high of every candle must equal the specified price range.

- The open of every candle must occur above the high or below the low of the previous candle.

- Every range candle must close when it hits a high or low, depending on whether it’s a bullish or bearish candle.

For example, if you set the price range to 50 ticks, then price within a single candle cannot travel further than 50 ticks from its low to its high. Once price has traveled that distance, a new candle will form.

This means that a green candle will close when price has traveled 50 ticks, which means the candle has hit its high. The same applies to red candles except in reverse.

The opening price of the new candle will be above the high of a green candle or below the low of a red candle. This is because the candle only plots price, independent of other factors. Therefore, the new candle will only open once price has moved.

Setting a Price Interval for Range Candles

Traditionally, the value of the asset you are trading would affect the price distance you would set. However, this applies less to Exocharts because we use ticks rather than assigning an absolute value to the price range. We’ll discuss more about ticks in the section on tick-based charts.

Suffice to say that because of the way ticks work, the difference in price between a cryptocurrency like bitcoin that is currently trading at $46,329 and Dogecoin that is going for around $0.24 won’t have a massive impact on how many range bars are printed on your chart.

For example, with the traditional approach to range bars, you would have to set your price range at as little as one cent for Dogecoin. However, if you try to use the same interval for bitcoin, your chart would be almost impossible to read.

So, while you can apply the same range across the board, regardless of instrument, it’s wiser to take a more personalized approach. For example, some recommend using a percentage of the average daily range of the instrument you are trading.

Also, consider your trading style. If you prefer a more short-term approach, you’d likely do better with a smaller price distance, which would allow you to more easily see any significant price movements taking place within the trading session. On the other hand, a longer-term trader might prefer a more considerable price distance to reduce noise and better identify price movements that are significant to that longer-term.

To set your desired price distance in Exocharts, you can either choose one of the presets from the menu or enter a custom range in the box.

 

Trading with Range Charts

Like TRev and P&F charts, range candles can help you see price without all the noise. It is much easier to identify trends and support and resistance levels when you eliminate all the bouncing price is prone to do within narrow ranges.

A classic strategy in trading using order flow and range candles is to analyze what happened in the market to make price travel that distance. In other words, you would use other Exocharts tools, such as the volume profile cluster, to see how volume affected the speed at which price moved in either direction.

 

RangeY Charts

Like range charts, rangeY charts also plot candles based solely on the variable of price. However, where range candles close when the price has moved the specified amount between the high and the low, in rangeY charts, the candle closes once the price has moved between the open and the high or the low.

In other words, a rangeY candle only plots the movement of price in one direction, resulting in an even greater level of noise reduction than range charts. This means you can get an even sharper view of the structure of the market.

So, let’s assume you’re trading bitcoin against USD. Your candle opens at $46,329, and you set a price range of 50 ticks. Price begins to rise but only moves by 45 ticks before it starts dropping. It continues to drop until it moves past the open. Then, it keeps going down until it hits 50 ticks below the open. At this point, this red candle closes, and a new one opens.

To set your desired price distance in Exocharts, you can either choose one of the presets from the menu or enter a custom range in the box.

Trading with RangeY Charts

As in the two charts above, rangeY charts make it easy for you to see where price has ranged for a prolonged period of time. You’ll be able to see significant price movements without all the clutter of the bouncing price tends to do between now donate ranges. This will make it far easier for you to identify support and resistance areas, thereby allowing you to trade them more effectively.


---

## Colors settings

<https://help.exocharts.com/hc/en-us/articles/360018308397-Colors-settings>

Colors settings

TPO color setting changes the overall look and feel of the TPO profile.

1 - TPO Letter/Text color mode (changes TPO letters color mode):

         Auto chart color - changes TPO letters color as the chart text settings;

         TPO letter color - changes TPO letters color to the 'TPO Letter' color scheme, the default is blue color;

         TPO mono-color - changes TPO letters color to the 'TPO Mono-color' scheme, the default is white color;

         TPO HeatMap color - changes TPO letters color to the 'TPO Heatmap' color scheme. The default is red and yellow colors;

         Candle Up/Down color - changes TPO letters color scheme to 'TPO Candle Up/Down' scheme. If within the letter range value is positive (open price higher than close), letter bar colored in green, if bar value is negative (open price lower than close) letter bar colored in red;

2 - TPO letter color: changes TPO letter color, override 'TPO Letter/Text color mode' settings; 

3 - TPO profile color mode (changes TPO profile color mode):

         TPO Mono color mode - changes TPO color scheme to mono colors. By default value area is colored in gray, and the outside value area is colored in blue colors. The feature duplicates in the quick access menu;

         TPO HeatMap - changes TPO color scheme to HeatMap colors. HeatMap techniques display magnitude by changing color. The feature duplicates in the quick access menu;

         TPO Candle Up/Down - changes TPO color scheme to candle up/down scheme. If the bar  value is positive (open price higher than close), letter bar colored in green, if bar value is negative (open price lower than close) letter bar colored in red The feature duplicates in the quick access menu;

         TPO Delta Per Price - changes TPO color scheme to delta price colors. If the price delta is positive, the appropriate letter bar is colored in blue color. If the price delta is negative, the appropriate letter bar is colored in red color. The feature duplicates in the quick access menu;

         Use Chart Cluster mode - changes view and color scheme as selected in the main chart cluster mode. It will apply the last setup of your main chart. Changing the cluster mode type immediately affects the TPO and the main chart. The feature duplicates in the quick access menu;

4 - TPO Mono color / outside VA color: changes TPO 'Value Area' color / on-off monochromic view / changes TPO outside 'Value Area' view;

5 - Add cluster fading: on/off cluster color fading for the selected fading mode;

6 - Fading mode (changes color fading calculation source):

         Time - cluster color fading based on time spent on the particular cluster. The darker the color, the more time spent to build a cluster and vice versa, the lighter the cluster, the less time takes to build a cluster;

         Volume - cluster color fading based on the volume traded by the cluster. The darker the color, the more volume traded at the cluster and vice versa, the lighter the cluster, the less trades made there;

         Delta - cluster color fading based on the traded volume delta for the particular cluster.  The volume delta color fading is distributed between the highest (darkest shading) and the lowest (lightest shading) delta of the TPO profile;

7 - Cluster fading max/limit: changing maximum and minimum fading boundaries. The limits for both options are: min 0 - 0.1, max - 1;

8 - TPO HeatMap colors 1-2: sets HeatMap color range from 1th to 2nd color. The magnitude is displayed as the intermediate colors between selected colors;

9 - TPO HeatMap colors 3-4: extends heatmap function to 4 colors range, from 1th to 4th. 2nd and 3rd colors are used as intermediate colors to form a heatmap;

10 - HeatMap color interpolation (defines the method how the gap is filled between the colors):

         rgb - RGB method creates color hues by specifying one color as full intensity (255), a second color with variable intensity, and the third color with no intensity (0);

         lab - L*A*B* method creates hues from three values: L - lightness, A - green & magenta, and B - blue & yellow;

         hsl - HSL method creates color hues from saturation and lightness (also called luminance);

         lch - LCH method creates color hues from lightness (percentage 1-100%), chroma (amount of color 0-230), and hue angle toward four colors red, yellow, cyan, blue; 

         Bezier - non-linear interpolation based on the Bezier curves;

11 - Continuous HeatMap for multi Sess.: if the HeatMap option is selected every new profile will be drawn in the heatmap color scheme.


---

## Trading components

<https://help.exocharts.com/hc/en-us/articles/42902532720145-Trading-components>

Order Form

To access the trading order form, click the T button in the top-right corner of any open chart.

 

- Margin Modes

Margin mode determines how margin is allocated and managed across your positions.

Cross Margin – Uses the entire account balance as shared margin across all open positions, helping reduce the risk of liquidation.

Isolated Margin – Allocates a specific margin amount to each position. Only the allocated margin is at risk for that position.

Portfolio Margin – Calculates margin requirements based on the overall risk of the portfolio. Margin requirements may be reduced when positions offset each other.

You can switch between margin modes here:

You can learn more about margin modes for each exchange here: https://www.bybit.com/en/help-center/article/Differences-Between-the-Margin-Modes-Under-the-Unified-Trading-Account

- One way vs Hedge mode

Position mode defines how positions can be opened for derivative instruments.

One-Way Mode – Allows a single position per instrument on derivative pairs.

Hedge Mode – Allows one long and one short position to be opened simultaneously on the same derivative instrument.

You can adjust the position mode here within the sidebar:

Note:
When both Isolated Margin and Hedge Mode are enabled, use the toggle button highlighted below, located next to the percentage hotkeys, to switch between the buy margin balance and the sell margin balance.

 

- Leverage

Leverage can be adjusted using the middle icon at the top of the order form..

 

- Price Field

The price field can automatically populate with either the best bid or the best ask price.

Adjusts price value by step price:

-
Settings

Adjust price field settings here:

 

Time in force selection:

    - good till cancelled

    - immediate or cancelled

    - fill or kill

For more information about Time in Force (TIF) options, see the exchange documentation: https://www.bybit.com/en/help-center/article/What-Are-Time-In-Force-TIF-GTC-IOC-FOK

 

Adjust step price for quick adjustment arrows:

 

Adjust offset for bid/ask price fill:

 

You can also auto fill the price field by clicking anywhere on the connected chart:

    - Click inside the price field. 

    - Click anywhere on the connected chart.

Bottom panel

This section covers the bottom area of the trading interface, which consists of the following components:

    - Positions
    - Orders
    - History
    - Balances

All components can be accessed from the bottom bar of the interface, where each section can be selected and expanded.


---

## Coinbase account setup

<https://help.exocharts.com/hc/en-us/articles/24483463531793-Coinbase-account-setup>

In order to connect to the live data feed from the Coinbase exchange via Exocharts Desktop Pro, users must obtain an API key to authorize the connection. To do this, follow the guide provided below for instructions on how to obtain and activate an API key:

 

1. Log in to Coinbase - navigate to the Coinbase website and complete the account registration process. If you already have an account, log in to access your account: Coinbase - log in

2. Navigate to API keys section - navigate to the developer's platform, API keys section and click on the "Create API key" button: Coinbase - API keys

3. Creating API key - After clicking the "Create API key" button, a new window will appear. In the "API key nickname" field, enter the desired name for the API key, select the View checkbox and click the "Create & Download" button.

4. Copying API key - Once you have created the API key, a new window will appear displaying the API key name and private key. It is important to copy both the API key name and private key and save them for later use. Once all the details have been saved, the window can be closed by selecting "I've saved my key."

5. Exocharts navigation - Open Exocharts Desktop Pro application. Navigate to the top left menu, choose "Manage," then select "Connection Manager."

6. Entering API key - In the Connection Manager, navigate to the Coinbase section and paste your API key name and Private key, then click the "Save" button.


---

## Depth of Market (DOM)

<https://help.exocharts.com/hc/en-us/articles/19451611024785-Depth-of-Market-DOM>

Depth of Market (DOM)

a thread 🧵 pic.twitter.com/p4tndbcVCj

— Luckshury (@Luckshuryy) September 7, 2023


---

## VWAP 2 / VWAP 3 settings

<https://help.exocharts.com/hc/en-us/articles/5821680215185-VWAP-2-VWAP-3-settings>

1.- Show VWAP 2/3: selecting the immediate box, displays the VWAP 2/3 on your current chart. Select the box beside it to choose the colour of the VWAP enabled.

 

2.- VWAP 2/3 mode: Selecting this box allows you to customize your VWAP's construction period based on the type of mode selected.

 

3.-  VWAP Line width: Adjust the numerical value to increase or decrease the width of VWAP 2/3.

 

4.- VWAP Dash custom/ defined: Select the immediate box to enable an EXO-made VWAP 2/3 dash appearance. Select the box furthest to the right to preview an assortment of other VWAP appearance options. 

 

5.- Reset default: Selecting this resets any made adjustments to the original default settings.


---

## Exochart Web

<https://help.exocharts.com/hc/en-us/articles/4413995353489-Exochart-Web>

Exochart web platform

A brief overview of the Exocharts web platform:

Exocharts Web and Desktop platforms were developed to provide comprehensive and intuitive orderflow charting data. The Web platform has limitations in functionality because of the data supplied by server limitations. The desktop version can handle more data because it is processed locally. Therefore the functionality of the web versions is limited compared to the desktop.

Differences between Web and Desktop platforms:

1 - Exchanges comparison: 

Web 
Desktop

Bitmex
Bitmex: Futures

Bybit
Bybit: Futures & Spot

Okex
Binance: Futures & Spot

Binance futs.
Woo-X: Futures

 
Bitget: Futures & Spot

 
Okx: Futures & Spot

 
Coinbase: Spot

 
CME: CBOT, COMEX, CME, EUREX, NYMEX

Besides the Web version having more exchanges, the Desktop version has more pairs.

2 - Functionality:

The Web platform is dedicated to charting only where the Desktop version can offer additional functionality. Functionality comparison:

Feature
Web 
Desktop

Charting
Yes
Yes

Templates
Yes
Yes

Drawing tools
No
Yes

Mrk, VA, POC, CPL, CPR
Yes
Yes

FPBS, TSize, DBars, OI, NL,NS
Yes
Yes

TPO
YES (limited functionality)
Yes

DOM
NO
Yes

Tape
NO
Yes

Trading
NO
Yes (Coming soon)

Multi-tab windows management
NO (only web browser functionality)
YES (multi-tab and sibling window management)

 

Charting window overview

1 - Profile information menu:

          Details - account information (status, username, email, history), subscription information, platform information;

          Payments -  subscription purchase page;

          Desktop Pro -  desktop token code and desktop versions download links;

          My screenshots - saved screenshots page;

          Delete Account -  account deletion page;

          Documentation - links to FAQ, User manual, and Roadmap;

          Community - links to the community pages (discord, Twitter, Youtube, etc.);

2 - Exchange and pair selection menu;

3 - Candle setup menu: period, tick size, cluster type, text type, and candle type;

4 - Liquidations indicator (13.1 & 13.2), Volume and trades information bar (15) menu;

5 - Indicators menu: FPBS, TSize, CS, DBars, OI, NL, NS, vWap;

6 - Default: reset to default settings button;

7 - Take a screenshot button;

8 - Settings and templates menu;

9 - Chart title: brief chart settings information;

10 - Price axis;

11 - Left toolbar menu: Markers, Value area, Point of control, Composite profile left & right, TPO, marks tree;

12 - Candle example;

13 - Rekt: 13.1 - Shorts liquidations, 13.2 - Longs liquidations;

14 -  Price marker;

15 - Volume and trades view bar;

16 - Indicators (FPBS, TSize, CS, DBars, OI, NL, NS, vWap) view bar;

17 - Indicators vertical axis bar;

18 - Horizontal axis timeline;

19 - Bottom toolbar menu: Sessions, Hours, X grid, Y grid, Crosshair view on-off;

20 - Chart view and control options: price scale lock, lock the view to the last candle, reset scales, enable Zoom scroll;

21 - Local time & timezone information.


---

## MacOs security issue

<https://help.exocharts.com/hc/en-us/articles/4409011080465-MacOs-security-issue>

We have noticed that some macOS versions deny starting the Exocharts application, especially after updating to the latest macOS update Ventura 13.0.1. Usually, the security notification window should pop up. If this window doesn't appear, you can navigate to the settings in the screenshots below and enable application management for Exocharts.


---

## How can I get an invoice?

<https://help.exocharts.com/hc/en-us/articles/4408963586705-How-can-I-get-an-invoice>

How can I get an invoice?

 

- After successfully purchasing a premium subscription, you will receive an email containing your purchase receipt. Please open the email and select 'View Receipt':

- Once you've selected 'View Receipt', a new window will open. Look for the 'Add Address & VAT Number' button and select it:

- This will open the invoice window. Select the 'This is a Business Purchase' option and fill in the company details:

- After filling in all the necessary details, press the 'Save' button. You will then be redirected to the invoice page, where you can download or print your invoice.


---

## Show Trade Count

<https://help.exocharts.com/hc/en-us/articles/4408860346769-Show-Trade-Count>

Show Trade Count:

 

The "Show Trade Count"  toolbar plug-in can be accessed by selecting the following icon on the left side of your charts screen:

 

Show Trade Count- Enable this setting to reveal the amount of buy and sell trades per candle on your current charts screen. This is displayed as a bar chart on the x-axis of your chart. By default buy trades are represented in green and sell in red.

 

Trades settings... - Selecting this link will re-direct you to the main chart settings where further altercations may be made.


---

## WEB window overview

<https://help.exocharts.com/hc/en-us/articles/4408770083857-WEB-window-overview>

WEB window overview

Exocharts web tool is a 3rd party software dedicated addon. Besides the chart and DOM windows, users can open third-party applications within the Exocharts software. The list of the is under active development and will be expanding by the updates.

After the opening application, the user must log in with personal credentials. The login data is collected only by chromium browser, but none of the data is gathered by Exocharts Pro software.


---

## Fib (Fibonacci) tool Settings

<https://help.exocharts.com/hc/en-us/articles/4408769892369-Fib-Fibonacci-tool-Settings>

Fib tool settings

Fibonacci retracement is the most common technical analysis tool used by traders. The indicator draws lines, the vertical distance between lines calculated by Fibonacci ratio (most common used include : 23.6%, 34.0%, 38.2%, 50%, 61.8%, 78.6%, 88.6 % and 100%). The tool is used to identify levels of support and resistance, stop-loss and take profit, or target price. These ratios are used as calculated retracement areas.

The Fibonacci tool has 8 built-in pre-sets, often used by traders.

1 - Line width: defines Fib tool lines width, min - 1, max - 20;

2 - Dash custom / defined: changes line to custom dashed view, dashing frequency min 1, max - 50/ defined line type from the list;

3 - Trend / Prices / Ratio: Trend - displays diagonal trend line, from the bottom left to upper right corner /  Prices - display price levels for each Fib line / Display FIB ratio numbers in percentage expression;

4 - Levels 1 - 10: settings are the same, but the impact will be on the particular line only:

          I - switched on/offline view,

          II - changes lien color,

          III - fills the upper background with respective color line shade,

          IV - custom Fib ratio number entering the field,

          V - ration number changing buttons, upper arrow increases the number and lower arrow decreases number;

5 - Background opacity: changes background color shade opacity, for all levels;

6 - Extend Left / Right: extends Fib lines to the left or right side of the screen;

7 - Text on Left: changes line text position from right to the left side;

8 - Lock: locks Fib indicator position on the chart;

Bottom panel:

9 - Save: saves changes under present preset;

10 - Save New: duplicates preset and saves changes as a new preset;

11 - Set Default: sets as default preset, every new Fib indicator will be loaded under this preset;

12 - Reset: resets preset to default values;

13 - Remove: deletes preset unrecoverably.


---

## CVD row settings

<https://help.exocharts.com/hc/en-us/articles/4408306102929-CVD-row-settings>

CVD row settings

Cumulative volume delta (CVD) displays the sum of the volume delta over the given period. It is a very useful indicator in the order flow analysis, as it indicates buying or selling pressure and market reaction to it.

1 - Row type: CVD (preselected)

2 - CVD source:

         Candle CVD - whole period delta volume calculated;

         TSize 7 CVD - trades over 6000 contracts cumulative delta volume distinguished;

         TSize 6 CVD - trades between 5000 - 6000 contracts cumulative delta volume distinguished;

         TSize 5 CVD - trades between 4000 - 5000 contracts cumulative delta volume distinguished;

         TSize 4 CVD - trades between 3000 - 4000 contracts cumulative delta volume distinguished;

         TSize 3 CVD - trades between 2000 - 3000 contracts cumulative delta volume distinguished;

         TSize 2 CVD - trades between 1000 - 2000 contracts cumulative delta volume distinguished;

         TSize 1 CVD - trades less than 1000 contracts cumulative delta volume distinguished;

3 - CVD type:

         Session - delta cumulated starting from the present session beginning;

         Full data - delta cumulated over the selected candle period. In the picture below, 182 days selected, it means the volume delta accumulated over 182 days.

4 - CVD background color +/-: changes delta row background color;

5 - Color grade steps: changes background color grading steps, min - 2, max - 100;

6 - Color grade stop %: changes minimum density of the background color. The bigger the value, the less density range is taken, min - 10, max - 100;

7 - Fade text: changes grading target. Instead of the cell background fading, the text is faded. When the option is selected, an additional checkbox appears, where the text background color could be changed;

8 - Short numbers: shortens long numbers to millions expression;

9 - Delete row: deletes the present row;

10 - + Add row: ads new row below the present row;

11 - + Clone row: duplicates the present row below.


---

## Previous day settings

<https://help.exocharts.com/hc/en-us/articles/4408165875729-Previous-day-settings>

Previous day settings

In order to see what the following rows and columns of adjustable boxes represent please head to the prior article on "Last Price Settings".

1. Enable previous day - 

Enable the previous day setting to show markers that are related to the previous days levels. Altering the colour of the box on its left, will in turn change the colour of all of your previous day markers.

2. Extend Left - 

Enabling this setting stretches all previous day markers to the far left hand side of your charts screen.

3. pdOpen - 

Enable this auto-marker to display the location of the previous days candle open on your chart.

4.p dHigh - 

Enable this setting to display the location of the previous days highest price level.

5. pdLow - 

Enable this setting to display the location of the previous days lowest price level.

6. pdEQ - 

Enable this setting to display the location of the previous days equilibrium (equilibrium being the 50% of the previous days fluctuation).

7. pdPOC - 

Enable this setting to display the previous days POC (POC being the Point of Control where the most volume during the day has been). (based off tick setting).

8. pdVAH - 

Enable this setting to display the VAH of the previous days range. (based off tick setting) 

9. pdVAL - 

Enable this setting to display the VAL of the previous days range. (based off tick setting) 

10. Show Lines / Dashed - 

Enable the box on the left to enable all the previous days auto-markers to have horizontal lines protruding from them in a horizontal manner.  Enable the box on the right, in order to  make the lines appear as dashed lines. 

11. Show Labels / Bordered - 

Enable the box on the left to have labels on each of your previous day auto-markers based on their heading (i.e. pdHigh). Enable the box on the right to create a border on the enabled labels. 

12. Show Prices / Bordered - 

Enable the box on the right to display a highlighted box which indicates the precise price that each previous day auto-marker lies at. 

13. Daily tick * (sync with chart) - 

Enable this setting to synchronise the ticks for the previous day auto-markers with the tick used for your chart. 

14. Daily Tick * - 

Alter the numerical value of this setting in order to adjust the ticks used to calculate the previous days auto-markers. 

15. Use Raw POC - 

Enable this setting to base your previous days POC off the standard 1 tick (raw) value.


---

## Chart Settings 

<https://help.exocharts.com/hc/en-us/articles/4408108175633-Chart-Settings>

Chart settings: 

Chart settings can be found via the following:

> Right - click on your charts screen that you would like to change.

> Select "Chart Settings".

> Select the "Chart" category on the left hand side.

The following image previews the available setting options for the "Chart" settings when no changes have been made.

1. Enable main chart - 

Disabling this setting will ultimately remove all critical data from your current charts screen. This includes the main visuals such as chart candles and any relayed information such as cluster type and text types on the candles. 

 

2. Top info -

Enabling this setting, displays the key chart information for each specific candle that your horizontal cursor lies on. This information as default includes the following: Open/High/Low/Close price value, Volume, Delta, Buys and Sells of each candle.

 

3. Top info OHLC / Vol, Delta / Buys, Sells -

 - The first box (from left to right) is the setting box that enables the Open, High, Low and Close of each candle to be displayed in the top line info on your charts screen.

 

- The second box is the setting box that enables the total Volume and Delta of each candle to be displayed on the top line info of your charts screen.

 

- The third box is the setting box that enables the total Buy and Sell orders of each candle to be displayed on the top line info of your charts screen. 

 

4. Bottom Info - 

Enabling this setting allows specific information to be displayed on the bottom axis of your charts screen. 

 

5. Bottom Info Generic / Filters / Time Zone - 

- The first box (form left to right)  is the setting box that enables the generic information including the data source order type and value of each tick to be displayed on the bottom axis of your charts screen.

 

- The second box is the setting box that enables the filters that are enabled on your chart (if any) to be displayed on the bottom axis of your charts screen. 

 

- The third box is the setting that enables the current time zone being used to be displayed on the bottom axis of your charts screen. 

 

6. Price Axis width - 

Altering the numerical value of this setting allow you to change the width of the price axis, placed by default along the right hand side of your charts screen. Increasing the value, increases the width of the price axis, utilising more space on the chart. 

 

7. Hide zeros - 

Enabling this setting will remove any statistical value on your chart that would usually be displayed as 0.

 

8. Volume height - 

Altering the numerical value of this setting allows you to reduce and increase the height of any volume graph on your charts screen. Evidently, typical bars of volume on your charts, size can be increased or decreased.

 

9. Show watermark / short - 

Enabling this setting displays a shadowed text behind your charts screen known as a watermark, that shows the symbol pair, exchange and candle rotational period you are using. Select the box beside to reduce the information displayed to just show the symbol pair you are using. 

 

10. Watermark max. size - 

Adjusting the numerical value of this setting allows you to change the size of the font used to show the watermark. 

11. Show Timer - 

Enable this setting to show the time remaining on each candles rotational period in the bottom right hand corner of your chart.

12. Show Memory stats -  

Enable this new feature to show the total RAM usage of your charts screen.


---

## Bid-Ask Profile

<https://help.exocharts.com/hc/en-us/articles/4407881061777-Bid-Ask-Profile>

Bid-Ask Profile

 

The Bid-Ask Profile is an overlay that reveals the volume traded on the buy (bid) and the sell (ask) sides at each price point. In essence, it is a more detailed volume overlay, making it a highly valuable tool in any trader’s arsenal.

The Bid-Ask Profile is powerful because it helps you understand the type of activity, moving prices. You can gain far more insight into market reversals and whether or not there is enough activity to sustain a trend.

For example, if there is an uptrend, you should see an increase in volume on the bid side because buyers are bidding more than those who are asking so asks become filled and price proceeds positively. Conversely, if there is a downtrend, there should be an increase in volume on the ask side because, asks exceed the bid amounts so bid orders get filled and price proceeds negatively. Price movements only occur due to aggressive orders which can be clearly seen in further detail using delta as your text.

Like with the other overlays, you can activate the Text Bid-Ask option to see the exact figures. You can also opt for a Text Delta or Volume overlay, as well as activating Imbalances.

You also have the option of modifying the appearance of the candle, to feasibly see what is occurring in the market.

Once again, be mindful of tick size. The smaller the tick size, the more detailed information you will get, but the risk of noise increases exponentially.


---

## Time-Based Charts

<https://help.exocharts.com/hc/en-us/articles/4406168219665-Time-Based-Charts>

Time-Based Charts

 

Time-Based Charts:

Time-based charts or rotation periods are what most traders are used to using. On a time-based chart, candles are plotted using time as the primary variable. Thus, even if there is no price movement, a candle will still be formed on a time-based chart, though it will appear simply as a horizontal line. 

For example, on a 15-minute chart, a new candle will form every 15 minutes, regardless of what’s happening in the market. Therefore, on these types of charts, a candle represents a unit of time, whereas how the candle is drawn represents price activity.

If trading and price activity occurs, the candle will depict the high, low, open, and close of that asset’s price during that selected unit of time. This means that every trading session will have the same number of candles determined by the period you set.

In Exocharts, you can use time-based charts with intervals ranging from one second to 1 billion months. 

It is key to note that by upgrading your Exocharts subscription to a more premium version, allows you access to all time variables, that may not be available on your current subscription.


---

## Classic candle types

<https://help.exocharts.com/hc/en-us/articles/360018447878-Classic-candle-types>

Classic candle types

Mono candle

Mono candles Display the Open, High, Low and Close (OHCL) of the candle in a mono color. 

 

Color candle

Color candles display the candle OHLC but candles that close higher than they open and candles that close lower are a different color.

 

Bordered candle

Bordered candles show the OHLC and differential between ascending and descending candles, They also draw a border around the candle body and color the candle wicks separately

 

Flat candle

Flat candles are essentially the same as color candles. However, the candle bodies are filled in.


---

## POC, VA settings

<https://help.exocharts.com/hc/en-us/articles/360018446458-POC-VA-settings>

POC, VA settings

Present tab changes only  TPO profile 'Point of control' and 'Value area' settings:  

1 - Show VA Lines / Extend: on-off value area top and bottom edges line / on-off line extension to the right edge of the profile;

2 - Show VA background: on-off value area background / change value area background color;

3 - Naked VA area: extend value area background to the right side, until the first candle on the way, or the right edge of the chart; 

4 - Show VA range text: on-off value area price range text /  change text color;

5 - Show POC Ray: extend POC line to the right edge of the profile /  change extended line color;

6 - Naked POC Ray: extend POC to the right side, until the first candle on the way, or the right edge of the chart; 

7 - Show POC price: on-off POC price view/change POC price color;

8 - Use volume for VA POC calculation: change value area calculation source from time to volume.


---

## Order types

<https://help.exocharts.com/hc/en-us/articles/42902936977937-Order-types>

Limit Order

A limit order places an order at a specified price.

To place a standard limit order:

Order Form → Limit tab
Quantity → Value greater than 0
Price → Enter a limit price
Action → Select Buy / Long or Sell / ShortLimit

Limit Order Toggles:

Post – Ensures the order is placed as a maker. If the order would execute immediately, it is cancelled.

Reduce – Reduces an existing position when executed. Requires an open position.

Cond. – Creates a conditional order using a trigger price. The limit order is placed only after the trigger price is reached.

TP/SL – Sets a take profit and or stop loss after the order is executed.

Market Order

A market order executes immediately at the best available price.

To place a standard market order:

Order Form → Market tab
Quantity → Value greater than 0
Action → Select Buy / Long or Sell / Short

Market Order Toggles:

Reduce – Reduces an existing position when executed. Requires an open position.

Cond. – Creates a conditional market order using a trigger price.

TP/SL – Sets a take profit and or stop loss after the order is executed.

Conditional

A conditional order is triggered when the market reaches a specified price.

To place a conditional market order:

Order Form → Market tab
Cond. → Enabled
Trigger Price → Enter the desired trigger price
Action → Select Buy / Long or Sell / Short

Once the trigger price is reached, the market order is executed automatically.


---

## Woo-X Application ID Guide

<https://help.exocharts.com/hc/en-us/articles/20506978981777-Woo-X-Application-ID-Guide>

To access real-time data:
Please login to Woo-X,  and copy your Application ID from `Subacounts and API` section.


---

## CVD Divergences

<https://help.exocharts.com/hc/en-us/articles/19451705951377-CVD-Divergences>

CVD Divergences

a thread 🧵 pic.twitter.com/7ACtlmXOGj

— Luckshury (@Luckshuryy) August 14, 2023


---

## Session Split settings

<https://help.exocharts.com/hc/en-us/articles/4413158671889-Session-Split-settings>

Session Split settings

Defines the color settings for the different sessions TPO profiles. 

1 - Show session names: on-off session names view under profile title.

2 -


---

## As a free user, can I see TPO charts?

<https://help.exocharts.com/hc/en-us/articles/4409283368977-As-a-free-user-can-I-see-TPO-charts>

As a free user, can I see TPO charts?

 

On the web version, trial users are currently limited to using TPO with only the ETHUSD and XBTUSD pairs from the Bitmex exchange, and only with a candle time frame of hours.

On the Desktop version, users have the ability to access all available features, including TPO. However,  it is limited to use with SHIB, SOL, and DOGE coins in any pairs combination.


---

## I have paid and it still says trial

<https://help.exocharts.com/hc/en-us/articles/4409011088145-I-have-paid-and-it-still-says-trial>

I have paid and it still says trial!

 

Our payment collector, Paddle, handle all the payments. 

Every transaction that goes through the Paddle system is allocated a fraud score. The score is dependent upon how likely it is that the transaction is a case of card misuse or fraud. This score is increased by a number of different factors including but not limited to: recent fraudulent transactions on the card, recent transactions on the card under a different name, or a number of recent transactions on the same card at varying locations.

If the fraud score is deemed too high, our platform will flag the transaction for manual approval. 

At this point, Paddle will put an authorization hold on the customer’s money in their payment account for the transaction. This will then only be processed if the flagged order has been manually approved, and the customer is charged. If the flagged order is deemed fraudulent or illegitimate, the money is released back to the customer via their method of purchase, and they are not charged.

Typically flagged orders are handled by a member of the team within 1-2 hours but can take up to 24 hours.

If you want to contact regarding flagged order or require the product as a matter of urgency, don't hesitate to contact the Paddle support team here with the email address you have used to purchase Exocharts subscription.


---

## How to connect dxFeed data?

<https://help.exocharts.com/hc/en-us/articles/4409019317905-How-to-connect-dxFeed-data>

How to connect dxFeed data?

Please note that the dxFeed data is only available in the Exocharts desktop version. Additionally, dxFeed data plans do not include an Exocharts premium subscription, which is not required to use the dxFeed data.

To connect to the dxFeed data on Exocharts, please follow the steps below:

1. Get the Exocharts premium subscription: https://exocharts.com/status/payments

2. Download the desktop applications: https://exocharts.com/status/desktop/token

3. Get the dxFeed data plan: https://get.dxfeed.com/orders/new/exocharts

4. Open connection manager on Exocharts:

5. Enter your dxFeed login credentials:

     5.1. Copy subscription credentials from dxFeed confirmation email:

     5.2. Paste the details into the Exocharts connection manager:

6. Download the instruments:

7. Choose your instrument. You can search function or navigate by browsing:

After the connection is established, it can be used for charts and DOM until it is disconnected.

Please note: that the dxFeed connection allows only one active connection at a time. If you were connected form another device, you must reconnect to dxFeed data and redownload the instruments.


---

## Show Candle Statistics

<https://help.exocharts.com/hc/en-us/articles/4408860375441-Show-Candle-Statistics>

Show Candle Statistics:

 

The "Show Candle Sticks" feature is accessible via the following icon on the left hand-side of your charts screen:

 

Show Candle Sticks -enable this feature to display the statistics of each candle. The statistics shown include total candle volume and candle delta. This is displayed above each candle, where total volume is coloured in mustard and delta, differs between green and red whether the delta is positive or negative. 

CS Settings... - selecting this link will re-direct you to the main chart settings where further altercations may be made.


---

## Templates menu

<https://help.exocharts.com/hc/en-us/articles/4408770068241-Templates-menu>

Template menu

The Templates menu will allow managing Exocharts templates: create, save, load, import, save. All the templates have two loading options, full settings load and colors only load. Please note that Web and Desktop templates formats are different; therefore, web templates could be imported only via the desktop templates menu. However, the desktop templates could not be imported to the web platform.

1 - Active template display area: shows currently loaded template name. If no templates are loaded, by default, exchange, pair, and the period name are displayed. 

2 - Desktop templates folder: this is the default folder and could not be deleted by the user;

3 - Web templates folder: the folder is created after the web import action. Every new import creates a new folder;

4 - Clone: this refers to cloning the currently loaded template or setup if none of the templates loaded;

5 - Save to disk: this refers to saving the presently loaded template or layout if none of the templates loaded;

6 -  Create a new folder;

7- Add a new template: Create a new template from the current setup;

8 - Minimise folder;

9- Load Colors: loads only colors setup from the template;

10 - Load Full: loads full template settings;

11 - Save current view: save the current view to the respective template;

12 - Clone: duplicates chosen template;

13 - Save to disk: save the template to a custom location;

14 - Delete: delete chosen template unrecoverably;

15 -Import file: imports templates from the file. Only files with Exocharts Desktop Pro templates extension (*.etp) are supported;

16 - Delete folder: deletes the folder unrecoverably;

17 - Import web: Imports templates from Exocharts Web. Please note to import from the web, you must be signed in to your web account. 

Please note: web templates can be imported only with Desktop supported exchanges!


---

## LinReg (Linear Regression) channel settings

<https://help.exocharts.com/hc/en-us/articles/4408769901457-LinReg-Linear-Regression-channel-settings>

LinReg (Linear Regression) channel settings

The linear regression indicator plots prices, over time, along with a normal distribution. This tool is used in technical and quantitative analysis in financial markets. Standard deviation lines indicate overbought and oversold areas, as well as entry price, stop-loss, and exit prices.

LineReg indicator has 4 commonly used, built-in presets, Default, Mini Channel, Single, Ray.

1 - Color / Split  / Width: changes standard deviation lines settings. Color - changes the background color of positive price deviation area/switches on or off deviation lines / changes the background color of negative price deviation area/changes deviation lines width;

2 - Color / Split  / Width: changes mean lines settings, available only when the standard deviation is switched on. Color - changes the background color of positive price deviation area/switches on or off means line / changes the background color of negative price deviation area/changes mean line width;

3 - Dash custom / defined: when checkbox selected dashing line frequency settings appear (min - 0, max - 50), when the checkbox unselected, predefined line selection option appears.

4 - Extend Left/Right: extend lines to the left and right directions, to the end of visible area;

5 - STDDEV channel - hides standard deviation lines, only mean line is visible;

6 - Source: defines the source of data for  linear regression calculation:

         POC - candle point of control defined as a source;

         VAL - candle values are low defined as a source;

         VAH - candle value area high defined as a source;

         VALVAH/2 - the sum of the VAL and VAH divided by two defined as a source;

         Open - candle open price defined as a source;

         High - candle high price defined as a source;

         Low - candle low price defined as a source;

         Close - candle close price defined as a source;

         OC/2 - the sum of the candle open and close divided by two defined as a source;

         HL/2 - the sum of the candle high and low divided by two defined as a source;

         OHCL/4 - sumo of the candle open, high, close, and low divided by four defined as a source; 

7 - Lock - locks LinReg indicator on the chart

Bottom panel:

8 - Save: saves changes under present preset;

9 - Save New: duplicates preset and saves changes as a new preset;

10 - Set Default: sets as default preset, every Linear Regression will be loaded under this preset;

11 - Reset: resets preset to default values;

12 - Remove: deletes preset unrecoverably.


---

## POC row settings

<https://help.exocharts.com/hc/en-us/articles/4408314458001-POC-row-settings>

POC row settings

Point of control row (POC) displays respective candle point of control price level. It is an additional option to display candle POC on the chart. 

1 - Row type: POC (preselected)

2 - POC background color: changes POC background color. Two color boxes represents candle positive and negative candle color. By default green and red colors selected respectively.

3 - Color grade steps: changes background color grading steps, min - 2, max - 100;

4 - Color grade stop %: changes minimum density of the background color, the bigger the value, the less density range is taken, min - 10, max - 100;

5 - Fade text: changes grading target, instead of cell background faded, the text is faded. When option selected, additional checkbox appears, where text background color could be changed;

6 - Delete row: deletes the present row;

7 - + Add row: ads new row below the present row;

8 - + Clone row: duplicates the present row below.


---

## Developing week settings

<https://help.exocharts.com/hc/en-us/articles/4408172656785-Developing-week-settings>

Developing week settings

In order to see what the following rows and columns of adjustable boxes represent please head to the prior article on "Last Price Settings".

1. Enable developing week - 

Enable the developing week setting to show markers that are related to the developing week levels. Altering the colour of the box on its left, will in turn change the colour of all of your developing week markers.

2. Extend Left - 

Enabling this setting stretches all developing week markers to the far left hand side of your charts screen.

3. wOpen - 

Enable this auto-marker to display the location of the developing week candle open on your chart.

4. wHigh - 

Enable this setting to display the location of the developing weeks highest price level.

5. wLow - 

Enable this setting to display the location of the developing week's lowest price level.

6. wEQ - 

Enable this setting to display the location of the developing week's equilibrium (equilibrium being the 50% of the previous days fluctuation).

7. wPOC - 

Enable this setting to display the developing week's POC (POC being the Point of Control where the most volume during the day has been). (based off tick setting).

8. wVAH - 

Enable this setting to display the VAH of the developing week's range. (based off tick setting) 

9. wVAL - 

Enable this setting to display the VAL of the developing week's range. (based off tick setting) 

10. Show Lines / Dashed - 

Enable the box on the left to enable all the developing week auto-markers to have horizontal lines protruding from them in a horizontal manner.  Enable the box on the right, in order to  make the lines appear as dashed lines. 

11. Show Labels / Bordered - 

Enable the box on the left to have labels on each of your developing week auto-markers based on their heading (i.e. wPOC). Enable the box on the right to create a border on the enabled labels. 

12. Show Prices / Bordered - 

Enable the box on the right to display a highlighted box which indicates the precise price that each developing week auto-marker lies at. 

13. Weekly tick * (sync with chart) - 

Enable this setting to synchronise the ticks for the developing week auto-markers with the tick used for your chart. 

14. Weekly Tick * - 

Alter the numerical value of this setting in order to adjust the ticks used to calculate the developing week's auto-markers. 

15. Use Raw POC - 

Enable this setting to base your developing week's POC off the standard 1 tick (raw) value.


---

## VA (Value area), POC (point of control), Imbalance settings

<https://help.exocharts.com/hc/en-us/articles/4408108187537-VA-Value-area-POC-point-of-control-Imbalance-settings>

VA, POC, Imbalance settings:

VA, POC, Imbalance settings can be found via the following: 

> Right - click on your charts screen that you would like to change.

> Select "Chart Settings".

> Select the "Chart" category on the left hand side.

 

1. Scale cluster by lower bound -

Enabling this setting, reconfigures the cluster settings to be scaled to the Lower bound of the chosen tick setting, you have preset on your chart.

 

2. Show VA -

Enable this setting to display a highlight on each candle that segregates the Value Area to be distinctive. This can be representative through the shading of the candle.

 

3. Show VA lines -

Enabling this setting allows you to have a a configuration of the VA where lines can be seen on each candle to make it easier to distinguish between the outer and inner Value Area of each candle.

 

4. Outside VA opacity -

Altering the numerical value of this setting allows you to change how visible the outer VA of each candle is.

 

5. VA % -

Altering the percentage value of this setting allows you to adjust the calculation method that is used to calculate the VA on your chart for candles and ranges as a whole. (Recommended values are 68 and 70 %) 

 

6. Show POC -

Enable this setting to highlight the POC of each candle printed in a red colouring so that it is clearly visible. The POC will be calculated based on the current selected tick size for your chart. (colouring can be adjusted in the "Colors" Setting.)

 

7. Use raw POC -

Using the Raw POC setting allows you to readjust the POC of each printed candle to be based off the amount of volume transacted based on 1 tick of the trading asset.

 

8. POC fill / border - 

Enable the box on the left to have the POC of your chart to be highlighted and filled in the colour red. (colouring can be adjusted in the "Colors" Setting.)

 

9. POC border width -

Alter the numerical value of this setting in order to adjust the width of the border that surrounds each POC. Values range between 1 and 5. 

 

10. POC border Full width - 

Enable this setting in order to maximise the width value of the POC border applied to your charts screen. 

 

11. Show naked POC lines - 

Enable this setting on order to extend any POC line from each candle until it has been clearly revisited by another printed candle. This by default is shown in a red colouring. 

 

12.  Imbalance(%) -

Alter the numerical value of this setting in order to re configure Exo-desktop's database calculations required to show an imbalance on your charts screen. Values of 250-400 are commonly used and recommended. 

 

13. Show imbalances boxes -

Enable this setting to create a more distinctive appearance of your candles imbalances. This creates a bordered box in black with the imbalance in a green or red highlight. 

 

14. Imbalance ignore zeros -

Enabling this setting allows you to to filter out any values of imbalance that would've been created from values of 0. In return the charts calculation system disregards these values as imbalances if the opposing side has a value of 0.


---

## Quantity-Based Charts

<https://help.exocharts.com/hc/en-us/articles/4406927044881-Quantity-Based-Charts>

Quantity-Based Charts

 

Volume-Based Charts

Volume charts use the quantity of an asset that is traded to plot candles. The trader is able to set the specific quantity.

If you set a quantity of 100,000, a new candle will print every time 100,000 units of the chosen asset is traded. For example, on your chart, each newly printed candle will indicate that 100,000 USD of bitcoin, for example, have been bought and sold in total.

The only thing that matters on a volume chart, is the overall quantity being traded.

So, one candle could consist of multiple smaller transactions, one larger transaction, or even part of a transaction. Regardless, as soon as 100,000 USD of bitcoin has been traded, for example, the candle will close and a new candle will open, as you can see in the Volume Chart below.

The advantage of a volume-based chart is that it enables one to confirm healthy market movements and breakouts.

Conversely, with a volume chart, you can see exactly how many units of the asset are being traded. Of course, the more candles you see being printed, the faster the market is moving, and vice versa.

 

Choosing the Volume Interval for Your Chart

Selecting the volume interval (the quantity per candle) for your chart depends on the asset you are trading. For assets with larger trading volumes, like bitcoin, you might choose a higher interval per bar to reduce the noise and increase the accuracy of your analysis.

The chart below is set at a volume of 100,000 USD for bitcoin. As you can see, a lot of candles were drawn in the span of an hour, making it challenging to analyze the market effectively.

However, when we switch to a volume of 1 million, there’s a lot less noise to deal with, and market movement appears “smoother”, hence becomes easier to analyse.

With a lower volume asset, like Dogecoin, you would do the opposite. If you set the volume too high, you’ll end up with a chart that is barely moving. Therefore, you’ll want to choose a volume that’s lower so you can see price action more clearly.

Common choices for volume chart intervals include large numbers such as 500k, 1M, 5M & 10M in some cases.

To set the volume level in Exocharts, navigate to the chart selection menu and either choose a preset or input a custom volume interval in the box. Smart inputs, make it easier to find your desired volume presets, and is saved once chosen under the period section.

 

Delta Charts

Delta represents the difference between market buys and sells at every price level or over a specific period of time. It is calculated by subtracting the volume of an asset traded aggressively at the Bid price from the volume traded at Ask price.

Generally, a positive Delta is indicative of a higher volume of aggressive buys, while a negative Delta indicates a higher volume of aggressive sells.

Let’s take a look at how Delta is calculated. Suppose that 100 bitcoins were bought at market at the asking price of $43,959.70. The following trade consisted of a sale of 150 bitcoins at market at the Bid price of $43,970.70. In this case, Delta is calculated by deducting the 150 bitcoins sold from the 100 bitcoins bought which occurred throughout the chosen period of time, resulting in -50BTC delta. Remember, Delta is always calculated by subtracting the volume bought from the volume sold.

Delta is powerful because it represents total market buys and sells in a given period, and is only market orders that move the market, commonly known as aggressive order flow.

In a Delta chart, each candle represents a specific quantity of Delta, which you can set according to your preferences. A green Delta candle consists of an overall positive Delta, while a red candle consists of a cumulative negative Delta.

So, for example, let’s say that you set your Delta to 100,000. That means that each green candle represents a total difference between volume bought and volume sold of positive 100,000, whereas each red candle represents a difference of negative 100,000. As soon as the Delta of 100,000 is achieved (positive or negative), the current candle will close, and a new one will form.

To set the Delta interval per candle in Exocharts, navigate to the chart selection menu and either choose a preset or input a custom Delta in the box.

 

Trades Charts

In Exocharts, trades charts show a specific number of transactions per candle, which you can set according to your preference. Unlike volume charts, where each candle represents the volume of the asset traded, in trades charts, you will be working with the number of trades.

 A trades chart looks prints a new candle, every time the chosen amount of trade transactions are completed.

For example, if your trades chart was set at 21, a new candle is plotted per every 21 trades, regardless of volume, delta or time. 

To set the number of trades per candle in Exocharts, navigate to the chart selection menu and either choose a preset or input a custom figure in the box.


---

## Dekstop system requirements

<https://help.exocharts.com/hc/en-us/articles/4406161693841-Dekstop-system-requirements>

System requirements

 

Minimum Specifications for Windows PCs:

-
Operating System: Windows 8 or later (64-bit)

-
Processor: Intel® 4th generation or newer, or equivalent AMD processor

-
RAM: 8 GB (16 GB recommended)

-
Graphics Card: AMD, Nvidia, or integrated Intel HD Graphics with at least 4 GB of VRAM

-
Storage: HDD (SSD or NVMe recommended)

Minimum Specifications for macOS Computers:

-
Operating System: macOS 15 Sequoia (latest version only)

-
Processor: Apple Silicon only (Intel-based Macs are not supported)

-
RAM: 8 GB (16 GB or more recommended)

-
Graphics Card: Integrated Apple GPU or discrete AMD/Nvidia with at least 4 GB of VRAM

-
Storage: HDD (SSD or NVMe recommended)

-
Note: Intel-based Macs and MacBook Air with Intel HD Graphics are not supported.

Important:Exocharts uses a 3D engine to render charts, which relies heavily on your graphics card.We recommend updating your graphics card driver to the latest version from the manufacturer's website for optimal performance.

Note:To improve performance, we suggest reducing the number of lookback days. This helps decrease load times and RAM usage.


---

## Embedded candle types 

<https://help.exocharts.com/hc/en-us/articles/360018447918-Embedded-candle-types>

Embedded candle types

Embedded display types are embedded into the candle cluster. 

 

OHLC

OHLC candles display the candle open, high, low and close always to the left of the cluster.

 

OC and HL

Both OC and HL are essentially the same as OHLC. The candle is always displayed to the left of the cluster. However, OC only displays the open and close of the candle, whereas HL only displays the high and low of the candle.

Note how HL candles build the body of the candle from the high and low. There are no wicks.

 

Embed

Embed display type will be different depending on what kind of cluster type is selected.

For clusters that are "1-sided" (volume profile, volume cluster, delta profile, delta cluster) the candle will appear on the left of the profile as OC candles. The difference is that Embed candles are overlapping the cluster whereas OC candles are displayed as separate from the cluster.

When using "2-sided" clusters (bid-ask profile, delta ladder, delta ladder profile), the candle will appear in the centre of the cluster. Also, the candle will display as a OHLC candle.


---

## Volume Cluster

<https://help.exocharts.com/hc/en-us/articles/360018308857-Volume-Cluster>

Volume Cluster

 

 The Volume Cluster type is similar to Volume profile, but instead of volume bars, volume clusters are displayed. In Volume cluster mode, cluster colours represents the quantity of volume traded at the particular price level within the candle. The greater the volume, the darker blue the cluster is filled, and the lower the volume, the more the cluster colour tends towards a white. 

Volume cluster shading could be calculated by 3 methods:

- Adaptive: unique algorithm choosing best fit for order flow  analysis (most common).

- Current rotation: color shading based off of single candle data

- Fixed Volume: color shading  created from custom Maximum volume

Following image represent adaptive volume color shading method:

In this image current rotation volume color fading mode displayed:


---

## Chart Trading

<https://help.exocharts.com/hc/en-us/articles/42903265250321-Chart-Trading>

Chart trading allows orders and position management directly from the chart interface.

 

Placing Order

To place an order directly from the chart:

Select the plus (+) icon next to the price axis at the desired price level on any chart with a connected account.

 

Select the order type from the popup menu.

Note:
The order and its parameters are synchronized with the order form on the right side of the chart. Any adjustments made in the order form will update the chart-based order placement accordingly.

Cancel Order

To cancel an order, click the X button on the order displayed on the chart.

Adding TP/SL

A take profit or stop loss can be added to an existing position directly from the chart.

Hover over an existing position to display the TP (Take Profit) and SL (Stop Loss) controls.

 

Click and drag the TP or SL level to the desired price, then click Apply.

For information on placing a limit or partial TP/SL, refer to the Partial TP/SL section.

Partial TP/SL

Partial TP/SL allows closing a portion of a position at a specified level.

Drag the TP or SL level on the chart as described in Adding TP/SL. Adjust the percentage by clicking and dragging the square handle, or select the Partial tab in the order form. 

Click Apply either on the chart or in the order form

For limit-based partial exits, refer to Limit TP/SL.

Limit TP/SL

Limit TP/SL places the take profit or stop loss as a limit order instead of a market order.

Drag the TP or SL level from an existing position as described in Adding TP/SL.

Open the Partial tab in the order form.

Enable the Limit option instead of Market.

Adjust the trigger price by manually entering a value in the TP Trigger field, or by dragging the trigger handle directly on the chart.


---

## Trapped Value Area (TVA)

<https://help.exocharts.com/hc/en-us/articles/19451660333713-Trapped-Value-Area-TVA>

Trapped Value Area (TVA)

Execution Trigger

🧵 Thread pic.twitter.com/ixEnyJBmwy

— Luckshury (@Luckshuryy) July 28, 2023


---

## How to become premium user?

<https://help.exocharts.com/hc/en-us/articles/4409155448465-How-to-become-premium-user>

How to become a premium user?

 

To access all of Exocharts' features, a premium subscription is necessary for both the web and desktop versions. The web version subscription grants access solely to its corresponding platform, while the Desktop Pro subscription offers access to both the desktop and web platforms.

To become a premium user, kindly follow the steps below:

1. Please register your account by clicking on the link provided below: https://exocharts.com/login

2. Proceed to the page to activate the premium plan. https://exocharts.com/status/payments

3. Please select your preferred subscription duration: 1 month, 3 months, or 6 months.  

4. Please select your preferred payment method: debit/credit card or Paypal.

5. Please follow the payment instructions displayed on the screen to activate your premium plan. Once the payment is successful, your premium plan will be activated.

 

Please note: Some payments may take up to 24 hours to be validated, as they undergo additional security checks. Once the validation process is completed, the payment will either be validated or refunded.


---

## Why was I charged more than is specified in your price list?

<https://help.exocharts.com/hc/en-us/articles/4409023799185-Why-was-I-charged-more-than-is-specified-in-your-price-list>

Why was I charged more than is specified in your price list?

 

You were additionally charged your country's VAT as described in EU Directive 2006/112/EC. 

The Exocharts.com web page lists our price for the service, then payment collector, Paddle, is obliged to collect the appropriate VAT depending on your country and transfer this VAT to your country treasury. Depending on the law in your area, VAT may differ from 4% to 27%.

 

For more information about VAT and sales taxes, use the following links:

https://paddle.com/support/what-is-vat/

https://paddle.com/support/how-does-paddle-handle-vat-on-my-behalf/

https://paddle.com/support/which-countries-does-paddle-charge-vat-for/


---

## Context menu

<https://help.exocharts.com/hc/en-us/articles/4408851436689-Context-menu>

Context menu

To access and expand the context menu, click the left mouse button anywhere on the chart screen area.

1 - Show: menu duplicates toolbar icons (Show main chart, Show Composite Left CPL, Show Composite Right CPR, Show Object tree, Show Templates, Auto Price scale, Lock to last Center Lock to last, Show session marks, Show X grid, Show Y grid, Show CrossHair, Snap CrossHair, Reset Scale);

2 - Edit: 

         Short numbers: shortens the numbers within the candle;

         Zoom to cursor: refers to zooming options. When selected the screen zooms to that area where the mouse is pointing at. When deselected, the zooming center will be the center of the window;

         Scale clusters by lower band:

         Use Raw POC: override chart Tick settings for the POC calculation. POC calculation changed to 1 tick, chart Tick size settings did not change; 

         Show Nacked POC: extends POC lines to the right side of the screen;

         Show Imbalances Boxes: shows imbalance boxes by coloring number background with a black box;

         Direction Candle Thick: changes candle border thickness for a more convenient candle view;

         Show memory usage: shows memory usage bar at the top right corner of the window;

3 - Chart settings...: open settings window in Chart settings tab;  Colors, CPL, CPR, TPO);

4 - Marker settings...: open the settings window in the Auto-Markers settings tab;

5 - <- CPL settings...: open Composite Profile left settings;

6 - -> CPR settings...: open Composite Profile right settings;

7 - TPO Settings...: open TPO settings, this option is available only on the TPO mode;

8 - Reset All TPO merges, this option is available only on the TPO mode;

9 - Data:

         Re-download this day data: refresh historical day data from the server;

         Re-download this week's data: refresh historical week data from the server;

10 - Reload chart: reload active chart view.


---

## Anchored vWap settings

<https://help.exocharts.com/hc/en-us/articles/4408777688337-Anchored-vWap-settings>

Anchored vWap settings

The Anchored VWAP essentially is the same as traditional VWAP. The only difference is the customizable time frame. In traditional VWAP, the calculation starts at the beginning of the day and ends with the last bar of the chart. Anchored VWAP period is more flexible because the user could customize the time period from the beginning to the end of the period. vWap is used by traders to determine intraday trends, and anchored vWap is used to determine trends over the selected period.

Anchored vWap has built-in 6 presets, commonly used by traders.

1 - VWAP on/color/Width: on-off VWAP line / changes vWap line color / changes VWAP line width, min - 1, max  - 100;

2 - Background Up/Down: on-off background color of VWAP line are. If enabled, upper and lower background color selection option appears;

3 - Show CVD,  Color +/-: on-off CVD line at the bottom of VWAP area. If enabled, positive and negative CDV delta color selection option appears;

4 - Each TSize line color/width - this is optional VWAP lines filtered by trades size. Levels settings come from the TSize indicator settings. The seven levels are available as the additional filtered trades VWAP lines. Every levels has common setting: on-off TSize / change TSize line color; change line width (min - 1, max - 20);

5 - Anchor to the Last: stick the right side of the VWAP to the last candle. As long as the new candle appears, VWAP will be extended to the last candle;

6 - Dash custom / defined: changes line setting. When the checkbox is selected, dashing line frequency settings appear (min - 0, max - 50), when the checkbox is unselected, a predefined line selection option appears;

7 - Lock: locks VWAP indicator on the chart,  Anchor to the last option selected, it continues to draw VWAP to the last candle;

Bottom panel:

15 - Save: saves changes under present preset;

16 - Save New: duplicates preset and saves changes as a new preset;

17 - Set Default: sets as default preset, every new vWAP indicator will be loaded under this preset;

18 - Reset: resets preset to default values;

19 - Remove: deletes preset unrecoverably.


---

## High-Low row settings

<https://help.exocharts.com/hc/en-us/articles/4408314469393-High-Low-row-settings>

High-Low row settings

H-Lrow display candle price range. Price range calculated by subtracting lowest candle price from the highest candle price. In other words it is a numerical expression of the candle price range.

1 - Row type: H-L (preselected)

2 - High low background color: changes H-L row background color;

3 - Color grade steps: changes background color grading steps, min - 2, max - 100;

4 - Color grade stop %: changes minimum density of the background color, the bigger the value, the less density range is taken, min - 10, max - 100;

5 - Delete row: deletes the present row;

6 - + Add row: ads new row below the present row;

7 - + Clone row: duplicates the present row below.


---

## IB (Initial balance), Stats settings

<https://help.exocharts.com/hc/en-us/articles/4408176043537-IB-Initial-balance-Stats-settings>

IB (Initial Balance), Stats settings

Initial Balance - defines price data of the first 30 minutes of the trading session. It is pretty often the activity of the first session hour is higher than the rest of the session. 

1 - Initial Balance: on-off initial balance view / define initial balance color;

2 - No. of first candles for IB: define a quantity of the first candles for initial balance calculation. By changing the number of candles and candle time period initial balance could be set to any time frame. By default candle period=30min, No. of first candles for IB=1;

3 - IB Lines / Extend: on-off initial balance lines / extend initial balance lines to the right edge of the profile;

4 - Show IB  background: on-off initial balance background-color /  define IB background-color; 

5 - Naked IB: extend initial background lines and background to the right side, until the first candle is on the way, or the right edge of the chart; 

6 - Show IB Range text: on-off initial balance price range, top, and bottom edges;

7 - Price statistics (left col.): on-off price statistics on the right side of the profile;

8 - Price statistics format:

         TPO - calculate opportunity clusters on the horizontal bar;

         TPO (Volume) - calculate traded volume on the horizontal bar;

         TPO ( Volume, Delta) - calculate volume delta on the horizontal bar;

9 - Price statistics short numbers: shorten numbers of the profile statistics


---

## Previous week settings

<https://help.exocharts.com/hc/en-us/articles/4408172668433-Previous-week-settings>

Previous week settings

In order to see what the following rows and columns of adjustable boxes represent please head to the prior article on "Last Price Settings".

1. Enable previous week - 

Enable the previous week setting to show markers that are related to the previous week levels. Altering the colour of the box on its left, will in turn change the colour of all of your previous week markers.

2. Extend Left - 

Enabling this setting stretches all previous week markers to the far left hand side of your charts screen.

3. pwOpen - 

Enable this auto-marker to display the location of the previous week's candle open on your chart.

4.pwHigh - 

Enable this setting to display the location of the previous week's highest price level.

5. pwLow - 

Enable this setting to display the location of the previous week's lowest price level.

6. pwEQ - 

Enable this setting to display the location of the previous week's equilibrium (equilibrium being the 50% of the previous week's fluctuation).

7. pwPOC - 

Enable this setting to display the previous week's POC (POC being the Point of Control where the most volume during the previous week  has been). (based off tick setting).

8. pwVAH - 

Enable this setting to display the VAH of the previous week's range. (based off tick setting) 

9. pwVAL - 

Enable this setting to display the VAL of the previous week's range. (based off tick setting) 

10. Show Lines / Dashed - 

Enable the box on the left to enable all the previous week's auto-markers to have horizontal lines protruding from them in a horizontal manner.  Enable the box on the right, in order to  make the lines appear as dashed lines. 

11. Show Labels / Bordered - 

Enable the box on the left to have labels on each of your previous week auto-markers based on their heading (i.e. pwHigh). Enable the box on the right to create a border on the enabled labels. 

12. Show Prices / Bordered - 

Enable the box on the right to display a highlighted box which indicates the precise price that each previous week auto-marker lies at. 

13. Weekly tick * (sync with chart) - 

Enable this setting to synchronise the ticks for the previous week auto-markers with the tick used for your chart. 

14. Weekly Tick * - 

Alter the numerical value of this setting in order to adjust the ticks used to calculate the previous week's auto-markers. 

15. Use Raw POC - 

Enable this setting to base your previous week's POC off the standard 1 tick (raw) value.


---

## Candle Text settings

<https://help.exocharts.com/hc/en-us/articles/360018447758-Candle-Text-settings>

Candle Text settings

Candle text setting refers to setting text information displayed within the candle.

1 - None: None of the text displayed;

2 - Volume: text shows the volume traded at each tick interval;

3 - Delta: text shows the difference between filled bids and asks (delta = bids - asks) at each tick interval. Delta calculated horizontally;

4 - Bid-Ask text displays the outstanding Bids and Asks at each price interval. Asks on the left, Bids on the right;

5 - Imbalance: is the same as Bid-Ask with additional imbalance indication. Bids and Asks compared diagonally, each Bid to the next Ask diagonally cell above. Imbalanced indicated by the black-boxed background color.

6 - Settings: text display settings.


---

## Delta Cluster

<https://help.exocharts.com/hc/en-us/articles/360018308877-Delta-Cluster>

Delta Cluster

 

The Delta cluster principal is the same as in Delta profile, displaying the difference between buys and sells. In Delta cluster mode, cluster colour represents positive or negative delta. The color shading method could be chosen by the user- either Delta based, or volume based. The shading calculation options being: Adaptive , current rotation or Fixed.

Adaptive - unique algorithm, calculates colour references from more than one candle based on the historical data. 

Current rotation - calculates colour fading within the candle;

Fixed - calculates colour fading based from selected number; 

Following image shows volume based Delta cluster:

In this image Delta cluster displayed based on delta:


---

## Positions Panel

<https://help.exocharts.com/hc/en-us/articles/42903673973009-Positions-Panel>

The Positions Panel displays all open positions and provides tools for filtering, closing positions, and managing TP/SL.

 

Filters

Positions displayed in the bottom panel can be filtered in the following ways:

Global account filtering via the bottom panel account filter (see Account Filtering).

Instrument-based filtering using the instrument pair selector shown at the top of the Positions Panel.

Close Position Menu

To close a position:

Ensure a position is selected.

Open the Position tab in the right-side menu.

 

Select the percentage of the position to close.

Choose whether to close using Limit or Market.

Close Position Toggles:

Post-only – Applies to limit orders only. Ensures the order is placed as a maker.

No Offset – Adjusts the order price relative to the best bid or ask.
When set to No Offset, the order is placed at the current best bid or ask (limit orders only).

Press Limit or Market to execute.

 

Entire TP/SL

An entire TP/SL applies to the full position size. Ensure a position is selected in the Positions Panel.

Open the TP/SL tab on the right-hand side.

Enter the TP or SL trigger price.

Press Apply.

TP/SL prices can also be adjusted using arrow keys or by manually entering a percentage-based distance from the current price.

 

Partial TP/SL

Partial TP/SL allows multiple exits at different levels. Ensure a position is selected in the Positions Panel.

Open the Partial tab on the right-hand side.

Select either TP or SL, then press the + button.

Set the quantity for the TP/SL.

Set the trigger price. When using a limit order, a limit price must also be specified.

Press Apply.

Multiple partial TP/SL orders can be added and amended. There is no limit to the number of partial TP/SL orders per position.


---

## Workspaces menu

<https://help.exocharts.com/hc/en-us/articles/12094113537041-Workspaces-menu>

!!! Under consturction !!!


---

## Can I get reverse charge VAT for business payment?

<https://help.exocharts.com/hc/en-us/articles/4409155374737-Can-I-get-reverse-charge-VAT-for-business-payment>

Can I get a reverse charge VAT for business payments?

 

Yes, the option to use reverse charge VAT is available. You must fill in all the necessary details during the initial payment steps. Please follow the instructions below:

1. Select a suitable subscription and begin the payment process;

2. Enter your email information, select your country, and click the "Continue" button:

3. Input your VAT number and other company details such as name, address, and country:

4. Scroll down the order summary page and click on the "Add VAT number" button:

5. If all details are entered correctly, pressing the "add VAT" button will set the new amount without VAT

Please note that if your VAT number is not registered with the legal companies database, the VAT will not be deducted.


---

## Time row settings

<https://help.exocharts.com/hc/en-us/articles/4408778970897-Time-row-settings>

Time row settings

Time row displays candle building time in minutes. It useful, when candle periods others, than time based selected. For example, if the PnF candle period selected, beside the timeline on the bottom of the status bar displayed, time row from FPBS displays PnF candle building time in minutes.

1 - Row type: Time (preselected)

2 - Time background color: changes time row background color;

3 - Color grade steps: changes background color grading steps, min - 2, max - 100;

4 - Color grade stop %: changes minimum density of the background color, the bigger the value, the less density range is taken, min - 10, max - 100;

5 - Fade text: changes grading target, instead of cell background faded, the text is faded. When option selected, additional checkbox appears, where text background color could be changed;

6 - Inverse color fading: from the highest value most dense colored to lowest value most dense colored;

7 - Show raw seconds: changes time measurement units, from minutes to seconds;

8 - Delete row: deletes the present row;

9 - + Add row: ads new row below the present row;

10 - + Clone row: duplicates the present row below.


---

## Measure tool settings

<https://help.exocharts.com/hc/en-us/articles/4408769950737-Measure-tool-settings>

Measure tool settings

The Measure tool provides additional information about the market from the selected on-screen chart range. Candles data summary is displayed at the bottom of the selected area range. The tool displays volume, CVD, OI, candle High and Low, selected range price delta, and REKT's. Measure tool does not have integrated any presets, but the user could create their own presets.

Measure tools have two different drawing options, bottom to top and top to bottom. By drawing from bottom to top the area will be shaded in blue color and the summary information background will be a blue color. By drawing from top to bottom the area will be shaded in red color and the summary information background will be red color.

1 - Row 1, From: displays selected range beginning date and time;

2 - Row 1, To: displays selected range the end date and time;

3 - Row 1, Range Vol.: displays selected range total volume;

4 - Row 1, Range CVD: displays CVD over the selected period;

5 - Row 1, OI Delta: displays OI delta over the selected period;

6 - Row 2, High: displays highest price value reached by the candle in the selected range;

7 - Row 2, Low: displays lowest price value reached by the candle in the selected range;

8 - Row 2, Range: displays price delta (numeric value and percentage expression) over the selected range;

9 - Row 2, Long Rekts: displays sum of Long's liquidations (LRekt) from the selected range;

10 - Row 2, Short Rekts: displays sum of Short's liquidations (SRekt) from the selected range;

11 - Lock: locks Measure tool position on the chart; 

Bottom panel:

12 - Save New: duplicates preset and saves changes as a new preset;

13 - Set Default: sets as default preset, every new Measure tool will be loaded under this preset;

14 - Reset: resets preset to default values;

15 - Remove: deletes preset unrecoverably.


---

## Single Prints, Tails settings

<https://help.exocharts.com/hc/en-us/articles/4408168760593-Single-Prints-Tails-settings>

Single Prints, Tails settings

Single prints - the price levels of the profile where a single TPO letter is printed at a particular price. It indicates the market reaction to that price level. 

Tails - formed by single prints. At the bottom of the profile, the Tail is called Buying Tail, and at the top of the profile, the Tail is called the selling tail.

1 - Single Print / Print Range text: on-off single print view /  on-off single print text view;

2 - Single Print minimum TPO: define the minimum requirement of the TPO clusters to be in sequence to display;

3 - Single Print color: define single print color;

4 - Naked Single Prints: extend a single print line to the right side, until the first candle is on the way, or the right edge of the chart; 

5 - Sell Tail / Tail Range text:  on-off sell tail view / on-off sell Tail title text view;

6 - Naked Sell Tail: extend a sell tail line to the right side, until the first candle is on the way, or the right edge of the chart; 

7 - Sell Tail minimum TPO: define the minimum requirement of the TPO clusters to be in sequence to display;

8 - Sell Tail color: define sell tail color;

9 - Buy Tail / Tail Range text: on-off buy tail view / on-off buy tail title text view;

10 - Naked buy Tail: extend a buy tail line to the right side, until the first candle is on the way, or the right edge of the chart; 

11- Buy Tail minimum TPO: define the minimum requirement of the TPO clusters to be in sequence to display;

12 - Buy Tail color: define buy tail color;


---

## Developing month settings

<https://help.exocharts.com/hc/en-us/articles/4408172677393-Developing-month-settings>

Developing month settings

In order to see what the following rows and columns of adjustable boxes represent please head to the prior article on "Last Price Settings".

1. Enable developing month - 

Enable the developing month setting to show markers that are related to the developing month levels. Altering the colour of the box on its left, will in turn change the colour of all of your developing month markers.

2. Extend Left - 

Enabling this setting stretches all developing month markers to the far left hand side of your charts screen.

3. mOpen - 

Enable this auto-marker to display the location of the developing month's candle open on your chart.

4. mHigh - 

Enable this setting to display the location of the developing month's highest price level.

5. mLow - 

Enable this setting to display the location of the developing month's lowest price level.

6. mEQ - 

Enable this setting to display the location of the developing month's equilibrium (equilibrium being the 50% of the developing month's fluctuation).

7. mPOC - 

Enable this setting to display the developing month's POC (POC being the Point of Control where the most volume during the month has been). (based off tick setting).

8. mVAH - 

Enable this setting to display the VAH of the developing month's range. (based off tick setting) 

9. mVAL - 

Enable this setting to display the VAL of the developing month's range. (based off tick setting) 

10. Show Lines / Dashed - 

Enable the box on the left to enable all the developing month auto-markers to have horizontal lines protruding from them in a horizontal manner.  Enable the box on the right, in order to  make the lines appear as dashed lines. 

11. Show Labels / Bordered - 

Enable the box on the left to have labels on each of your developing month auto-markers based on their heading (i.e. mHigh). Enable the box on the right to create a border on the enabled labels. 

12. Show Prices / Bordered - 

Enable the box on the right to display a highlighted box which indicates the precise price that each developing month auto-marker lies at. 

13. Monthly tick * (sync with chart) - 

Enable this setting to synchronise the ticks for the developing month auto-markers with the tick used for your chart. 

14. Monthly Tick * - 

Alter the numerical value of this setting in order to adjust the ticks used to calculate the developing month auto-markers. 

15. Use Raw POC - 

Enable this setting to base your developing month POC off the standard 1 tick (raw) value.


---

## REKT (Liquidations) settings

<https://help.exocharts.com/hc/en-us/articles/4408108243601-REKT-Liquidations-settings>

REKT settings: 

Rekt settings can be found via the following: 

> Right-click on your charts screen that you would like to change.

> Select "Chart settings". 

> Select the Rekt category on the left hand side. 

 

1. Show REKT (Liquidations) -

Enable this setting to see positions being liquidated on your chart. The default colours for long positions being liquidated is red (market sell orders).

For short positions the colour is green (market buy orders). A liquidation is what we refer to when an accounts entire position has been forced to close at market due to lack of equity. 

 

2. Circle auto-size -

Enable the auto-size setting, in order to let exo-desktop automatically create a size relative to the size of positions being liquidated. 

 

3. Order size for max. radius -

Any chosen value for this setting will mean that any number equal to or greater than the chosen value will have the maximum circle size, in terms of liquidations. 

 

4. Max. circle radius - 

Altering the value of this setting, evidently changes the maximum possible size of a liquidation circle on your chart. 

 

5. Hide order less than -

Changing the value of this setting, means that liquidation orders of the chosen amount and lower will not be displayed on your charts screen.

 

6. Show order volume and price - 

Enable this setting to show each liquidations price level and order size.

 

7. Box behind text - 

Enable this setting when the above setting is enabled to place a bordered box around the statistics of each liquidation area, being easier to distinguish from the background of your chart. 

 

8. Short numbers - 

Enable this setting to abbreviate the value of orders to k's (thousands) , M's (millions) and B's (billions).


---

## Delta Ladder Cluster

<https://help.exocharts.com/hc/en-us/articles/360018447418-Delta-Ladder-Cluster>

Delta Ladder Cluster

 

Delta Ladder Cluster mode works exactly as delta cluster mode, except delta ladder cluster is divided into two columns. Sells are displayed on the left side, colored in fading red. Buys are displayed on the right side, colored in fading blue.  

In the delta ladder cluster, the information is more easily analyzed when implicating the bid-ask text. By using separate columns, the Delta ladder cluster makes it easier to see how the market is being influenced throughout the prices on a candle's rotation period. On the delta ladder cluster, only one column is shown per tick unit, either on the bid side or ask side, dependent on which side has more volume. 

Delta ladder cluster, therefore, enables you to visually see easier if the price is commonly selling or buying, allowing one to enhance their trading.

The image below represents the Delta Ladder Cluster view (without text):


---

## Orders Panel

<https://help.exocharts.com/hc/en-us/articles/42903794930833-Orders-Panel>

The Orders Panel displays all active and historical orders and provides tools for filtering, amending, and cancelling orders.

 

Filters

Orders can be filtered in the following ways:

Global account filtering via the account filter (see Account Filtering).

Instrument-based filtering using the instrument selector.

Order status filtering.

Amend Order

To amend an order:

Select an order in the Orders Panel.

Modify the required fields in the right-side panel and apply the changes.

Cancel Order

To cancel an order, click the X button in the row of the order you wish to cancel.


---

## Chart settings menu

<https://help.exocharts.com/hc/en-us/articles/12094171602449-Chart-settings-menu>

!!! Under construction !!!


---

## Trade count row settings

<https://help.exocharts.com/hc/en-us/articles/4408783986321-Trade-count-row-settings>

Trade count row settings

Trades row display number of trades. By selecting different trade source, sell or buy trades could be distinguished, as well as trades counting period, from trades pers second to trades per candle.

1 - Row type: Trades (preselected)

2 - Trade source:

         Trade count - display all trades executed within respective candle period;

         Sell trades - display trades sold to Bid, within respective candle period;

         Buy trades - display trades bought from Ask, within respective candle period;

         Trades per second - display number of trades per second, within respective candle period;

         Sells per second - display number of trades per second, sold to Bid, within respective candle period;

         Buys per second - display number of trades per second, bought from Ask, within respective candle period;

3 - Bid-Ask trade count: changes trade row background color;

4 - Color grade steps: changes background color grading steps, min - 2, max - 100;

5 - Color grade stop %: changes minimum density of the background color, the bigger the value, the less density range is taken, min - 10, max - 100;

6 - Fade text: changes grading target, instead of cell background faded, the text is faded. When option selected, additional checkbox appears, where text background color could be changed;

7 - Short numbers: shortens long numbers to thousands expression;

8 - Inverse color fading: from the highest value most dense colored to lowest value most dense colored;

9 - Delete row: deletes the present row;

10 - + Add row: ads new row below the present row;

11 - + Clone row: duplicates the present row below.


---

## Dynamic profile settings

<https://help.exocharts.com/hc/en-us/articles/4408777696145-Dynamic-profile-settings>

Dynamic profile settings

The dynamic profile is a tool to gather additional market information by drawing a candle on the selected area. This tool aggregates data off the chosen period and displays it as a candle. All the data is sourced from the candle within the selected location. Dynamic profile does not have integrated any presets, but the user could create their own presets. 

1 - Dash custom / defined: changes line setting. When the checkbox is selected, dashing line frequency settings appear (min - 0, max - 50), when the checkbox is unselected, a predefined line selection option appears;

2 - Border / Bg. colour: changes dynamic profile border-colour/ on-off background color/ changes background colour;

3 -  All other settings inherit from the main chart: by default, the settings are inherited from the main chart but could be changed by the user.  Changing the settings below does not impact the main chart settings, only changes dynamic profile settings;

4 - Cluster mode:

         Void: empty candle displayed;

         Volume Profile: displays total volume traded at specific prices during the candle rotation period;

         Delta Profile: display the difference between the volume bought and the volume sold at each price point within a candle;

         Bid-Ask Profile: displays volume traded on the buy and the sell sides;

         Volume Cluster: displays total volume traded at specific prices in colored clusters;

         Delta Cluster: display difference between the volume bought and, in fading colored clusters;

         Delta Ladder: delta clusters displayed in two columns clusters;

         Delta Ladder profile: delta shown in two-column horizontal bars;

5 - Text mode: 

         None: none of the text displayed;

         Volume: text displays the volume traded at each tick interval;

         Delta: text displays the difference between filled bids and asks (delta = bids - asks) at each tick interval. Delta is calculated horizontally;

         Bid-Ask: text displays the bids and asks filled at each price interval. Asks on the left, Bids on the                 right;

         Imbalance: the text is the same as Bid-Ask Text. However, imbalance text also highlights significant excesses of bids or asks. Bids and asks are compared diagonally; each bid against the next ask below, each ask against the next bid above. imbalanced values are highlighted either green or red depending on the direction. The % threshold for imbalance text can be altered in chart settings (250 = 250% or 2.5x).

6 - Candle type:

         None: no candle frames displayed;

         Color Candle: candle borders Open/Close displayed with High/Low (OHCL); 

         Color Box: candle borders Open/Close displayed without High/Low (OC);

         Bordered Candle: candle Open/Close area filled with color with separate border and High/Low (OHCL);

         Flat Candle: candle Open/Close area filled with color without separate border and High/Low (OHCL);

         OHLC: candle bar Open/Close displayed with High/Low (OHCL);

         OC: candle bar Open/Close displayed without High/Low (OC); 

         HL: candle bar High/Low displayed (HL); 

         Embed: embedded candle bar Open/Close displayed without High/Low (OC); 

         Exo Candle: Exocharts exclusive color set of Color Candle;

7 - Show VA / VA%: on-off volume area /  define volume area settings in percentage, the default  - 68%, min - 1%, max - 100%; 

8 - Outside VA opacity %: changes bars opacity outside volume area, the default settings - 80%, min - 1%, max - 100%;

9 - Show POC / Raw POC: on-off view of the POC / sets POC to raw - 1 tick settings, changing the dynamic profile settings does note impact POC settings;

10 - Show info: on-off info display board at the bottom of the dynamic profile; 

11 - Short numbers: shorten numbers of the dynamic profile numbers chosen bey text mode settings; 

12 - Tick* sync Chart: sync Tick settings from chart Tick settings. If the checkbox unchecked defines custom Tick settings for the dynamic profile; 

13 - Lock: locks Dynamic Profile on the chart; 

Bottom panel:

14 - Save New: duplicates preset and saves changes as a new preset;

15 - Set Default: sets as default preset, every new Dynamic Profile will be loaded under this preset;

18 - Reset: resets preset to default values;

19 - Remove: deletes preset unrecoverably.


---

## Volume profile settings

<https://help.exocharts.com/hc/en-us/articles/4408176069265-Volume-profile-settings>

Volume profile settings

Volume profile - show how much volume is traded at each price level. Volume profile supplements Market profile, though both data price-time and price-volume are essential, and synergies decision making.

1 - Show Volume Profile: on-ff volume profile view;

2 - Volume profile type:

        Volume profile - display volume profile based on the session traded volume;

       Delta % of Session - display volume profile based on the whole profile traded volume delta;

       Delta % of Bar - display volume profile based on the traded volume delta in the bar;

3 - VA Hollow / Outside VA Hollow: on-off hollow view of the volume profile value area / on-off hollow view of the volume profile outside value are; 

4 - Bar color / Border color: change volume profile value area bar color if the hollow effect is off / change volume profile value area bar border-color;

5 - Outside VA Bar  / Border color: change volume profile value area bar color if the hollow effect is off / change volume profile value area bar border-color;

5 - Show POC: on-off volume profile POC view;

6 - Profile Text type (change volume profile text source):

       None - no text displayed;

       Volume - traded volume displayed;

       Delta - traded volume delta displayed;

       Delta Colored - traded volume delta displayed, the numbers colored in two different colors, red (negative delta) and blue (positive delta);

       Volume, Delta - traded volume and delta text displayed;

       Volume % - traded volume percentage expression displayed;

       Delta % - traded delta percentage expression displayed;

       Delta % Colored - traded volume delta percentage expression displayed, the numbers colored in two different colors red (negative delta) and blue (positive delta);

7 - Profile Text short numbers: shortens volume profile numbers;

8 - Show Delta Overlay (on-off delta bars inside the volume profile):

       Delta background - fill the background of the profile with delta positive and negative colors (by default positive delta colored in blue and negative delta colored in red);

       Delta % of session - the same as in delta background, but instead delta derived from the whole profile;

       Delta % of Bar - the same as in delta background, but instead delta derived from the bar;

9 - Delta Overlay color - / +: change colors for negative and positive delta overlay;

10 - Profile slip side: invert side of the profile (by default profile is left-sided);

11 - Profile stick to the right: if the checkbox is selected, volume profile aligned to the right edge of the TPO profile, if unchecked, volume profile aligned to the end of the market profile;

12 - Profile max width: define maximum with of the volume profile (min - 10, max - 300)


---

## Position Tool

<https://help.exocharts.com/hc/en-us/articles/46028825672849-Position-Tool>

Position Tool
Exocharts Risk Management framework on the chart. Set your entry, targets, and stop. The tool sizes your position to match your risk:reward parameters. It automatically computes position size, risk/reward dollars, fees, liquidation price, breakeven price, and suggests exactly how much to trade at each level. Wider stop = smaller position. Sizing adjusts automatically for contract type, whether Linear, Inverse, Quanto, Spot, CME, Stock, etc.
Test out strategies against market structure levels on the chart: "If price tags this area and I take profit, how much leverage do I need to earn exactly 2:1 risk reward?"
Position Tool works on every instrument we support. Crypto perpetuals (linear and inverse), spot pairs, CME futures, stocks, and ETFs all work automatically. There's nothing to configure — the tool detects instrument type and adjusts its math internally.
Everything is built around a single idea: drop entry and stop once. Set your risk %. Let the math do the rest.
Skip to Risk management concepts below if you're new to using structured risk rules on trades. Answers to common questions are at the bottom (Q&A).
Getting started
Select the Position Tool from the left toolbar and click the chart where you want your entry price to be. Move your mouse to where you want the stop loss to be and click again to drop it. By default the tool initializes with a single take-profit level at 1:1 risk-reward ratio.
You can now drag the entire position up and down or drag individual levels to reprice them. Move the levels vertically using the left-side circle handles. Resize the tool horizontally using the right-side square handles. Double-click the tool to open its settings panel, or use the toolbar that appears above it when you interact with the tool.
Set your capital once
Position Tool requires you to set your account size once, before placing your first trade. Open the settings panel and specify:

-
Bank Equity — your total trading capital. Think of all wallets and exchanges added together. This is what drives position sizing.

-
Account Equity — currency specific. This is how much you currently have on the exchange where you're trading right now. This drives liquidation calculation.

-
Position Risk % — maximum risk you're willing to take on this trade if the stop is hit. Don't risk more than 1% per trade. Professionals typically use 1%.

These three variables persist across charts and reloads. You only set them once.
How position sizing works
Take a risk percentage. Drop your entry and stop levels on chart. The tool sizes your position so that if the price hits your stop you lose exactly your risk percentage of Bank Equity.
Drag your stop loss closer to entry → position size increases. Drag it away from entry → position size decreases. Your dollar risk never changes.
This is the formula Position Tool uses:
Position Size = (Bank Equity × Risk %) ÷ Distance to Stop
Example: 10,000account.Risking1100). Buy BTC at 100,000withstoplossat99,000. Distance from entry to stop is $1,000 per BTC.

Position Size = 100÷1,000 = 0.1 BTC

Stop loss triggers. You lost $100, nothing more.

Stop loss distance and position size update in real-time as you drag around. Position sizing is always visible in the info box along with your current risk dollars and % of bank.
All math adheres to standard derivatives pricing conventions. Fees are baked into every metric. Position Tool accounts for trading fees on risk dollars, reward dollars, breakeven price, and yes even on risk:reward ratios. Fees % setting determines trading fee percentage paid per side. Default is 0.1%.
Single vs Multi mode
The tool has two modes. Toggle using the Single / Multi button on the toolbar (or the Multi-Position Mode checkbox in settings).
Single mode is for isolated, single-entry positions. One entry. One stop. One take-profit. Basic focused trade with everything you need. Count buttons and weights editor are hidden.
Multi mode unlocks advanced features: multiple entries (DCA / scaling in), multiple take-profits (partial exits), multiple stops (scaling out of losers), spacing modes, weights editor for custom percentages per level.
Switch between modes and the tool remembers everything. Create 3 take-profit targets in Multi mode. Switch back to Single mode and they disappear, but they're hidden inside the tool — the math still sees all 3 targets. Switch back to Multi and they reappear.
UI elements
Image showing each UI element with a description.
Green zone — the profit zone between your entry price and targets.
Red zone — the loss zone between entry price and stops.
Info box — main summary panel. By default shows R:R ratio with qualitative label (Very Poor / Poor / Acceptable / Good / Great / Verify Target / Unrealistic). Click the kebab menu icon (⋮) to the right side of the info box to toggle additional rows that show Risk, Reward, Qty, Risk %, Margin, Leverage, Account, Bank, Fees. Choices persist per tool.
Info button (ⓘ) — top-right corner of info box, next to the kebab menu icon. Opens this Risk Management article as a modal overlay. Same content as below, repeated there for convenience.
Target pill (green pill, top one) — shows the currently visible outermost target price along with total % gain and cumulative dollars profit.
Stop pill (red pill, bottom one) — shows stop price with total % loss and risk dollars.
Per-level labels (right side of tool) — shows on each TP, SL, and entry line how much quantity will trade at that level, the price, cumulative % return, and cumulative P&L when that level fills.
Average line (orange dashed) — appears when you have multiple entries in Multi mode. Shows your weighted average entry price. All P&L references this price, not your individual fills.
Break-even wire (gray dashed line) — extends from TP1 showing where to move the stop after your first target fills to eliminate risk on the remaining position. Accounts for fees. Sits slightly above entry price for long positions (below entry for shorts).
Liquidation line (red dashed horizontal line) — your liquidation price based on leverage and account equity. If your liquidation level falls between your entry and stop loss the label switches to LIQUIDATION BEFORE STOP and flashes bright red. This tells you that if the trade moves against you your stop loss will never trigger; instead the exchange will liquidate your position first. Reduce leverage to move the liquidation price further away from entry price.
Count buttons (numbered squares, Multi mode only) — click to set how many TP, SL, or entry levels you want. The dropdown lets you set both the count and the distribution spacing.
Pen button (Multi mode only) — opens the Weights Editor where you customize percentage allocation per level instead of equal distribution.
Spacing modes
You have multiple levels between your entry and some outer bound. Take-profits for example. Levels need to be distributed somehow across that range. Position Tool has six modes:

Mode

Distribution

Linear
Equally spaced

Exponential
Narrow close to entry. Widely spaced towards bound.

Exp. Inversed
Wide near entry. Close together towards bound.

Fibonacci
Growth based on golden ratio. Very compressed near entry, then expands rapidly.

Logarithmic
Wide near entry. Close towards bound.

Log. Inversed
Close near entry. Wide toward bound.

Use exponential or logarithmic when you want partials to trigger quickly near entry, then leave the rest behind to hopefully catch a big move. Use inversed variants if you expect the price to overshoot your targets and want most partials to trigger near that far target.
Settings panel
Double-click the tool to open the settings menu.

-
Long / Short — trade direction.

-
Multi-Position Mode — enable/disable multi entries, stops, and targets.

-
Synth / Raw — Synth view shows P&L numbers in your settlement currency. Raw shows actual contract quantities per level in the exchange's currency. Useful when you're actually placing orders.

-
Bank Equity — your total capital. Drives position sizing.

-
Account Equity — your account balance on the exchange you're trading on right now. Drives liquidation calculation.

-
Position Risk % — how much percent of Bank Equity you're willing to lose if the stop is triggered. 1% is a professionally accepted default.

-
Position Size — automatically calculated from inputs above. Override manually (will recalculate your Risk % based off the new position size).

-
Leverage — does not affect position size. Only impacts margin required and liquidation price.

-
Leverage Type — Cross (protect position with entire account margin) or Isolated (protect position using only the position's own margin).

-
Fees % — trading fee percentage paid per side. Default is 0.1%.

-
Show Labels / Break Even / Liquidation — toggle visibility of each respective UI element.

Instrument detection
The tool auto-detects and adjusts for the differences across instruments:

-
Linear perpetuals (USDT/USDC settled) — positions show P&L in quote currency

-
Inverse perpetuals (coin settled) — positions show P&L in base currency, with inverse math applied correctly

-
Quanto perpetuals — e.g. BitMEX ETHUSD. Positions show P&L in a third currency, irrespective of the traded contract

-
Spot — no leverage available. No liquidation level.

-
CME futures (ES, MES, NQ, CL, GC, etc.) — applies correct contract multiplier; hides leverage and margin inputs (CME has its own margin system)

-
Stocks and ETFs — quantities automatically show in shares instead of contracts or coins

A blue note appears in the info box when a contract has a custom size. E.g. 1 OKX inverse contract = 100 USD. The note shows the conversion rate so you always know what a single unit you're trading is equal to.
Templates
Templates save a strategy, not a trade. Draw a position once with your preferred stop %, R:R targets, partial weights, risk %, leverage, and fee — save. Load it onto any chart at any price and the tool rebuilds every level proportionally around wherever you place your entry. Save a setup at BTC 100kinthemorning,loaditontoETHat3,500 in the afternoon, or onto a stock at $45 — same strategy, different prices.
When you load a template, entry stays exactly where you drew it. The stop is regenerated from the saved % distance: if the template was saved with a 1% stop, your new stop lands 1% below whatever entry you set, regardless of instrument. All TPs, SLs, and entry zone lines rebuild at the same proportional distance relative to the new entry-to-stop span. R:R from average entry is preserved automatically because every price scales uniformly — if you saved a 2:1 strategy, it loads as 2:1. Direction flips gracefully too: a long template loaded onto a short tool (stop above entry) regenerates the stop below entry and the TPs above, reinterpreting the geometry for the new direction.
What carries over from template: level counts and weights, spacing modes, risk %, leverage, fees, margin mode (Cross/Isolated), Synth/Raw preference, info-box visibility. What stays on the tool: its position on the chart, and your Bank Equity and Account Equity. A template shared from a trader with a 10kaccountdoesn′toverwriteyour50k account — position sizing then applies the template's Risk % to your real bank. None of the absolute prices (stop, TPs, SLs, entry lines) are stored in templates — only ratios — which is how a BTC template loaded onto a $0.50 altcoin stays coherent.
Six defaults ship out of the box: Scalp 0.5% · Single, Scalp 1% · Single, Intraday · Single, Intraday · Multi, Swing · Single, Swing · Multi. They cover a range of stop widths (0.5% scalp up to 3% swing), R:R ratios (1:1 up to 7R runners), and partial-exit ladders. Load any of them, edit, save over with a new name, or delete — they behave exactly like user-saved templates.
Use cases

-
Planning a swing trade setup. Set entry at support, stop below structure, then place three targets at successive resistance areas. Open the weights editor and allocate 50% / 30% / 20% to ensure most of the position exits at TP1 with the remainder allowed to run. One look at the R:R label in the info box tells you if the trade is worth taking or needs more consolidation.

-
Risk budgeting. Have 50,000capitalandonlyrisk1500 regardless of where you place the stop. Wider stop = larger position. Stop closer to entry = smaller position. Dollar risk does not change.

-
Comparing setups. Place two position tools on the chart with different configurations and compare their R:R labels. Quickly evaluate which setup has better risk-adjusted return before risking actual capital.

-
Pre-trade checklist. Switch to Raw mode. All per-level labels update to show exactly how many contracts / coins / shares to buy or sell at what price in the exchange's native units. Copy those values directly into your order form.

Risk management concepts
Everything below details the theory behind each feature of the Position Tool. If you've been trading for a while, consider this article a review. If you're new, hopefully this is where many of the tool's design choices start to make sense.
The 1% rule
Never risk more than 1-2% of your trading account on a single trade. A 10ktradingaccountshouldneverlosemorethan100-$200 on any given trade.
Why? An average 60% winner will still lose 5-7 trades in a row regularly. Risking 1% per trade, seven consecutive losses deplete your account by 7%. Painful, but survivable. Risk 10% per trade and the same losing streak cuts your account in half. Even if you win the next trade it's now an uphill battle:

- Lose 10% → need 11% gain to break even

- Lose 25% → need 33% gain to break even

- Lose 50% → need 100% gain to break even

Position sizing
Position Size = Risk Amount ÷ Distance to StopExample. 10kaccount,risking1100), buying BTC at 100kwithstopat99k. Distance from entry price to stop is $1k per BTC.
Position Size = 100/1k = 0.1 BTC. Stop loss triggers. You lost $100.
Same trade, different leverage:

- 1x → margin locked = $10,000 (entire account)

- 5x → margin locked = $2,000

- 50x → margin locked = $200

Risk stays $100 at all levels of leverage. Leverage only changes how much capital is tied up. More below.
Risk-reward ratio
R:R = Potential Reward ÷ Potential LossWith a 3:1 R:R you can lose 70% of trades and still make money:

- 10 trades at 3:1, 30% win rate

- 3 wins × 3,000=+9,000

- 7 losses × 1,000=−7,000

- Net: +$2,000

The info box shows R:R and a qualitative label → Very Poor / Poor / Acceptable / Good / Great / Verify Target / Unrealistic.
 

Range

Meaning

Below 1:1
Needs >50% win rate just to break even.

1.5:1 to 3:1
Professional sweet spot. Wrong more than you'd like but still profitable.

Above 5:1
Something is probably wrong. A stock moves 2% daily on average but has a 20% target? Verify prices and reset.

 
Partial take-profits
Set target. Set stop. Walk away.
Easy. Until the market does exactly what you expected it to, only faster. Entries over-hit. Moves stall at your target. Markets overshoot daily. You either exit too early or hold a trade through a reversal that eats your profit.
Solution: switch to Multi mode (toolbar button). Set 3+ targets instead of one.
Example. Entry $100k, buy 1 BTC.

- TP1 $103k → sell 0.3 BTC

- TP2 $106k → sell 0.3 BTC

- TP3 $112k → sell 0.4 BTC

Click the pen button to enable custom percentage splits per level instead of equal distribution (50% / 30% / 20%).
Maximum profit is capped once you enable partials. Price runs to 112k.Youmade7,500 instead of 12,000ifyou′dleftitallrideatTP3.Whatyougaininreturnis∗certainty∗.AfterTP1firesyou′velockedin900 regardless of what happens next.
The risk-free moment
Repeat the process until enough partials have fired that locked profit exceeds the worst-case loss on the remainder of the position. You are now literally risk-free.
Example. Entry @ 95kavgprice,1BTC.Stop80k.
After TP6:

- Locked profit: +$9,300

- Remaining position: 0.4 BTC

- Worst case stop: 0.4 × (80k−95k) = −$6,000

Net if stopped at 80k:∗∗+3,300**
The break-even wire shows where to move the stop after TP1 fills to eliminate risk on the remainder of the position. Sits slightly above entry for long positions because it accounts for trading fees.
Leverage
Leverage changes nothing about potential P&L. It only impacts how much capital is locked as collateral.
Example. Buying 0.1 BTC @ 100kwithstopat99k. Risking $100.

- 1x → margin locked $10,000

- 10x → margin locked $1,000

- 50x → margin locked $200

Identical trade size at every level of leverage. Only required margin changes.
The liquidation trap
Higher leverage pushes liquidation price closer to entry. 10x ≈ 10% away. 50x ≈ 2% away. 100x ≈ 1% away.
If liquidation price ends up between your entry price and stop loss, the exchange gets to close your position before your stop loss is triggered. You don't lose your planned $100 risk — you lose your entire margin. Reduce leverage until your liquidation price moves past your stop loss.
Cross vs Isolated
Cross margin locks up your entire account balance as collateral. Further away liquidation but if the trade goes bad you can lose your entire account. Isolated margin only uses the position's margin as collateral. Closer liquidation but if the trade goes bad your other funds are protected.
Fees
You pay fees to enter and exit a trade. Round trip 0.1% per side cuts a theoretical 2:1 trade down to just ~1.5:1 realized reward:risk. Every metric in the info box is calculated net of fees. The R:R shown is the real one, not the gross number your exchange shows.
Multiple entries
Multiple entries let you scale into a trade. If the trade goes your way you get a better average price. If the trade goes against you your first fills lose less dollars.

Buying 1 BTC total but split across multiple entries:

- Buy 25% at $100k

- Buy 25% at $98k

- Buy 50% at $97k

Weighted average entry price = $98,250
Multi mode enables multiple entries with the dropdown next to the count buttons. A dashed orange line shows your weighted average price. All P&L figures reference this price, not your individual entry prices.
Non-negotiable rule: total risk across all fills cannot exceed the Position Risk % you set. The tool enforces this for you. Scale into a trade using however many entries you want — 3, 10, 25 — it always adds up to your maximum account risk.
Raw vs Synth
Synth view shows P&L in your settlement currency (USDT for linear contracts, BTC for inverse). The dollar amounts your exchange balance actually changes by. Raw view shows actual contract quantities at exchange-native units — the numbers you actually type into your order forms.
Use Synth mode for planning trade setups. Switch to Raw mode when you're actually placing orders.
How to trade like a pro
These concepts are how professionals trade every day. Tips to help you improve yours.
Daily loss limit
Prop firms limit day-trading account drawdown to 2-3%. Hit the limit? Stop trading for the rest of the day. Without a stop: bad trade → frustration → revenge trades → blown account.
Set your own daily loss limit. Close the computer when you hit it. Seriously. Go watch Netflix or something.
Bet size = risk %
A trade you're 95% sure about risks the same as a trade you know is only 60/40. Neither trade has a higher probability because nobody has perfect conviction. Every trader has been positively certain about a trade that loses. Trade the same size every time. Feel emotions after trades are completed, not during.
Three questions before every trade

- Where am I wrong? → Stop loss. One price.

- Is reward worth the risk? → Check R:R. Acceptable? Then we have a trade. Below 1.5 = fold.

- Can I afford to be wrong? → Risk % > remaining daily loss limit = fold.

The Position Tool answers all three visually: stop line, R:R label, risk percentage.

- Three glances.

- Three answers.

- Three seconds.

Then trade or fold. Up to you.

Q&A
Q: I set target +24% above entry. Why does it show reward is only +15%? A: Because you're taking partial profits. Each partial exit is at a lower price than your final target. Only your last partial trades at the full +24% move. The cumulative column shows true total profit, which will always be less than all-out at the top.
Q: I changed my leverage from 10x to 50x. Why didn't my position size adjust? A: Leverage doesn't control position size. Risk % does. Leverage only affects how much margin you must lock. Same entry price, same stop price, same risk % = same position size at any leverage.
Q: Can't I just set stops for 20:1 risk:reward and only need to win 5% of trades? A: Math yes. Real life no. You can't hit 20:1 targets that far from your entry price reliably. Your win rate won't stay at 60% because 20:1 trades rarely fill. Suddenly you're losing more than you should and watching tiny losses pile up for months waiting on that one big winner. Pro range is 1.5:1 to 3:1.
Q: My stop is 95kbutliquidationisshowing96k. What happens? A: You get liquidated before the stop triggers. The exchange doesn't care about your stop price. It closes your position at 96kandyouloseyourentiremargin,notjustyour100 risk. Lower leverage until liquidation moves below your stop loss.
Q: Position Tool shows "OVER MARGIN — min leverage: 26x" in red. What does this mean? A: Position size exceeds account equity at the current leverage. You cannot open this trade with current settings. Add more funds, raise leverage to at least the 26x shown, or reduce position size.
Q: If I have 5 entries will the stop trigger after ALL entries have filled? A: The tool plans for the worst-case scenario, which is all entries fill then stop triggers. That's your maximum risk dollar amount. In reality, if price reverses after only 2 entries fill your actual realized risk was smaller. The tool always shows the worst-case scenario that can hurt you most.
Q: Entry 100k,stop99k, fees 0.1%. Why does break-even price show 100,200not100k? A: Because it costs you ~100toenterthetradeand 100 to exit. True break-even must account for both entry and exit fees. If you slide the stop loss up to raw entry price you still lose $200 to round-trip fees.
Q: What does "1 contract = 100 USD" mean in the info box? A: Some inverse exchanges like Binance Coin-M don't trade in BTC. You trade contracts that are denominated in USD. 1 contract = 100worthofexposure.Toget100k exposure at $100k BTC price, you need 1,000 contracts. The tool shows this alert so you know how many actual contracts to trade on the exchange.
Q: Synth vs Raw mode — which should I use? A: Synth view shows P&L amounts in your settlement currency (USDT for linear contracts, BTC for inverse). Shows how your exchange balance actually changes when the trade hits your targets. Raw view shows the numbers you actually type into order forms on the exchange — contract quantities in the exchange's native units. Plan the trade in Synth. Switch to Raw when placing orders.


---

## How I could change my email address?

<https://help.exocharts.com/hc/en-us/articles/4409282989841-How-I-could-change-my-email-address>

How could I change my email address?

 

To change your email address, kindly click on the link provided below and submit a support ticket. We will

process your request within 24 hours during work days.

Support ticket form


---

## MP (Market profile) statistics settings

<https://help.exocharts.com/hc/en-us/articles/4408176081297-MP-Market-profile-statistics-settings>

Market profile statistics settings

Market profile statistic -  user-defined profile data summary displayed at the top of the profile.

1 - Show MP statistics: on-off MP statistics view;

2 - MP statistics short numbers: shorten the MP statistics numbers for more convenient reading;

3 - Text opacity: change MP statistics text opacity (min - 1, max 100);

4 - Block 1/2/3/4 type (define each block type, the same options for all four blocks):

        None - none information of the block is displayed;

        TPO Total Count - count the total count of the TPO profile clusters;

        Total Volume - count the total volume of the profile; 

        Total Delta - calculate whole profile delta;

        Rotation factor - count of the rotation factors (rotation factor - method to assign a value to each time period: If the highest price of the current time period is higher than the previous time period’s highest reached a price, rotation = +1, If lower =-1. the same logic applied to the lowest values); 

        Start date - display start date and time of the TPO profile;

        Profile Open - display TPO profile opening price;

        Profile Close - display TPO profile closing price;

       Profile High - display TPO profile highest price;

       Profile Low - display TPO profile lowest price;

       Profile Range - display TPO profile price range delta;

       IB Range High - display TPO profile IB highest price;

       IB Range Low - display TPO profile IB lowest price;

       IB Rage - display TPO profile IB price range delta; 

       VA High - display TPO profile VA highest price;

       VA Low - display TPO profile VA lowest price;

       VA Range - display TPO profile VA price range delta;

       VA % settings - display chart settings VA percentage;

       TPO POC - display POC of the profile value;

       TPO vPOC - display volume POC of the profile value;

       TPOs Above/Below POC - display the numbers of TPO's clusters above and below of the POC;

       TPOs Above Below POC % - display the percentage of TPO's clusters above and below of the POC; 

       Vol. Above/Below POC - display the volume distributed above and below of the POC;

       Vol. Above/Below POC % - display the volume in percentage distributed above and below of the POC;

       CVD Above/Below POC - display the cumulated volume delta above and below of the POC;

       Avg Candle Range - calculate average candle building price range.


---

## ExoCharts Youtube videos

<https://help.exocharts.com/hc/en-us/articles/4406162501521-ExoCharts-Youtube-videos>

ExoCharts tutorials

In this section, we collect various Exochart tutorials posted by the community on YouTube.

Bitcoin Heroes

Bitcoin Orderflow Analysis with Exocharts TRDR & Tradinglite

 

Tradeiros

OrderFlow: FOOTPRINT CHARTS - Básico (Aula 1 de 10)

TPO: Básico - Introdução (Aula 2 de 10)

OrderFlow: CVD - Básico (Aula 3 de 10)

OrderFlow: Setups - FR - Falha no Rompimento (Aula 4 de 10)

Ferramentas: EXO CHARTS Parte I (Aula 5 de 10)

Análise Técnica Avançada - Perfil de Volume (Aula 6 de 10)

Indicadores: VWAP (Aula 7 de 10)

 

TradeWizards 

Bitcoin Trading Tutorial - Das Orderflow Prinzip und warum ich Exocharts verwende?

 

Gunslinger Trades

How to use Footprints in Exocharts | Live US Open Trading

Trading using Orderflow with Examples in Exocharts

Imbalances on Orderflow in Exocharts

 

Crypto Wizards

Reaction at KEY LEVEL explained | Bitcoin analysis

EXO CHARTS ABSORPTION TUTORIAL 

BTC trading with orderflow | EXO charts

 

Crypto Cowboy

Bitcoin Trading Volume with ExoCharts

An overview of the ExoCharts interface for traders. Learn the power of the footprint chart in trading.


---

## Delta Ladder Profile

<https://help.exocharts.com/hc/en-us/articles/360018309017-Delta-Ladder-Profile>

Delta Ladder Profile

 

Delta Ladder Profile mode is programmed congruently to Volume profile mode, except that information is displayed using 2 columns representing delta on the bid-ask sides. On the left side, colored in fading red, sells are displayed. On the right side, colored in fading blue, buys are displayed. 

Key to note: the colors displayed below may differ for your chart.

The image below represents the Delta Ladder Profile view:


---

## How can I  change my password?

<https://help.exocharts.com/hc/en-us/articles/4409011592977-How-can-I-change-my-password>

How can I change my password?

 

In order to reset your password, kindly click on the "forgot password" link that is available below:

https://exocharts.com/forgot-password


---

## MP (market profile) statistics 2 settings

<https://help.exocharts.com/hc/en-us/articles/4408168798737-MP-market-profile-statistics-2-settings>

Market profile statistics 2 settings

 

The settings of the market profile statistics 2 are the same as the MP statistics except it is displayed at the top on the right side of the TPO.


---

## How can I delete my account?

<https://help.exocharts.com/hc/en-us/articles/4409011608593-How-can-I-delete-my-account>

How can I delete my account?

 

To delete your account, please follow the steps outlined below:

1. Sign in to your account: https://exocharts.com/login

2. Navigate to the Top left menu -> Profile -> Delete Account, 

or follow the direct link: https://exocharts.com/status/delete-account

 

Please note: once the account is deleted, it cannot be restored.


---

## How do I log out from all devices?

<https://help.exocharts.com/hc/en-us/articles/4409283473425-How-do-I-log-out-from-all-devices>

How do I log out from all devices?

 

To log out of all devices, please follow these steps:

1. Sign in to access your account:https://exocharts.com/login

2. Navigate to the top-left profile menu

3. Select "Log Out" or "Logout All" devices option

 

Please note: logging out of devices may not occur immediately. To complete the session, it is necessary to close the browser. Upon reopening all previous browsers, you will be prompted to log in again.

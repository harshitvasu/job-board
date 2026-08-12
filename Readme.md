Step 1: Open all links as new tabs on chrome

Step 2: Create .csv using osascript


osascript -e 'set csvData to "Title,URL\n"' -e 'tell application "Google Chrome"' -e 'set windowList to every window' -e 'repeat with aWindow in windowList' -e 'set tabList to every tab of aWindow' -e 'repeat with aTab in tabList' -e'set tabTitle to title of aTab' -e 'set tabURL to URL of aTab' -e 'set csvData to csvData & "\"" & tabTitle & "\",\"" & tabURL & "\"\n"' -e 'end repeat' -e 'end repeat' -e 'end tell' -e 'set theFile to open for access file ((path to desktop as text) & "open_tabs.csv") with write permission' -e 'write csvData to theFile' -e 'close access theFile'

Step 3: copy paste csv to the /csv folder

Step 4: node server.js

Before everything do npm install first
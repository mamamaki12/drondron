// 操縦の練習のアプリに、自律飛行の機能を混ぜない
require('../../../shared/tests/site.js')(
  'simulator',
  /プログラム|自律|YOLO|見つけるAI|DS\.(Program|Editor|Vision|TARGETS)/,
);

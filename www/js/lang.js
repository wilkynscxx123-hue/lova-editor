// The app's words in ten languages. English is the key, so a missing word simply stays English.
export const LANGS = [['en', 'English'], ['pt', 'Português'], ['es', 'Español'], ['fr', 'Français'], ['ar', 'العربية'], ['ja', '日本語'], ['ru', 'Русский'], ['vi', 'Tiếng Việt'], ['tr', 'Türkçe'], ['zh', '中文']];
const TABLE = `Media|Mídia|Medios|Médias|وسائط|メディア|Медиа|Phương tiện|Medya|媒体
Sound|Som|Sonido|Son|صوت|サウンド|Звук|Âm thanh|Ses|声音
Text|Texto|Texto|Texte|نص|テキスト|Текст|Văn bản|Metin|文字
Shape|Forma|Forma|Forme|شكل|図形|Фигура|Hình|Şekil|形状
Assistant|Assistente|Asistente|Assistant|المساعد|アシスタント|Помощник|Trợ lý|Asistan|助手
Captions|Legendas|Subtítulos|Sous-titres|ترجمة|字幕|Субтитры|Phụ đề|Altyazı|字幕
Beats|Batidas|Ritmo|Rythme|إيقاع|ビート|Ритм|Nhịp|Ritim|节拍
Adjust|Ajuste|Ajuste|Réglage|ضبط|調整|Коррекция|Điều chỉnh|Ayar|调整
Solid|Cor sólida|Color sólido|Uni|لون|単色|Заливка|Màu nền|Düz renk|纯色
Camera|Câmera|Cámara|Caméra|كاميرا|カメラ|Камера|Máy quay|Kamera|摄像机
Group|Grupo|Grupo|Groupe|مجموعة|グループ|Группа|Nhóm|Grup|组合
Ungroup|Desagrupar|Desagrupar|Dégrouper|فك المجموعة|グループ解除|Разгруппировать|Bỏ nhóm|Grubu çöz|取消组合
3D model|Modelo 3D|Modelo 3D|Modèle 3D|نموذج ثلاثي الأبعاد|3Dモデル|3D-модель|Mô hình 3D|3B model|3D 模型
Paste|Colar|Pegar|Coller|لصق|貼り付け|Вставить|Dán|Yapıştır|粘贴
Marker|Marcador|Marcador|Repère|علامة|マーカー|Метка|Điểm dấu|İşaret|标记
Look|Aparência|Aspecto|Apparence|المظهر|外観|Вид|Giao diện|Görünüm|外观
Project|Projeto|Proyecto|Projet|المشروع|プロジェクト|Проект|Dự án|Proje|项目
Edit|Editar|Editar|Modifier|تعديل|編集|Изменить|Sửa|Düzenle|编辑
Color|Cor|Color|Couleur|اللون|色|Цвет|Màu|Renk|颜色
Animate|Animar|Animar|Animer|تحريك|アニメ|Анимация|Tạo chuyển động|Canlandır|动画
Split|Dividir|Dividir|Couper|تقسيم|分割|Разрезать|Tách|Böl|分割
Body parts|Partes do corpo|Partes del cuerpo|Parties du corps|أجزاء الجسم|体のパーツ|Части тела|Bộ phận cơ thể|Vücut bölümleri|身体部位
Transform|Transformar|Transformar|Transformer|تحويل|変形|Трансформация|Biến đổi|Dönüştür|变换
Effects|Efeitos|Efectos|Effets|تأثيرات|エフェクト|Эффекты|Hiệu ứng|Efektler|特效
Presets|Predefinições|Preajustes|Préréglages|إعدادات جاهزة|プリセット|Пресеты|Mẫu sẵn|Hazır ayarlar|预设
Speed|Velocidade|Velocidad|Vitesse|السرعة|速度|Скорость|Tốc độ|Hız|速度
Volume|Volume|Volumen|Volume|الصوت|音量|Громкость|Âm lượng|Ses düzeyi|音量
AI|IA|IA|IA|ذكاء اصطناعي|AI|ИИ|AI|Yapay zekâ|AI
AI tools|Ferramentas de IA|Herramientas de IA|Outils IA|أدوات الذكاء الاصطناعي|AIツール|Инструменты ИИ|Công cụ AI|Yapay zekâ araçları|AI 工具
Mask|Máscara|Máscara|Masque|قناع|マスク|Маска|Mặt nạ|Maske|蒙版
Masks|Máscaras|Máscaras|Masques|أقنعة|マスク|Маски|Mặt nạ|Maskeler|蒙版
Blend|Mesclar|Fusión|Fusion|دمج|合成|Смешивание|Hòa trộn|Karıştır|混合
Blend mode|Modo de mesclagem|Modo de fusión|Mode de fusion|وضع الدمج|合成モード|Режим смешивания|Chế độ hòa trộn|Karışım modu|混合模式
Link|Vincular|Vincular|Lier|ربط|リンク|Связать|Liên kết|Bağla|链接
Keys|Quadros-chave|Claves|Images clés|مفاتيح|キー|Ключи|Khung khóa|Anahtarlar|关键帧
Keyframes|Quadros-chave|Fotogramas clave|Images clés|إطارات مفتاحية|キーフレーム|Ключевые кадры|Khung hình khóa|Anahtar kareler|关键帧
Key rows|Linhas de chaves|Filas de claves|Lignes de clés|صفوف المفاتيح|キー行|Строки ключей|Hàng khóa|Anahtar satırları|关键帧行
Hide rows|Ocultar linhas|Ocultar filas|Masquer lignes|إخفاء الصفوف|行を隠す|Скрыть строки|Ẩn hàng|Satırları gizle|隐藏行
Puppet|Marionete|Marioneta|Marionnette|دمية|パペット|Марионетка|Con rối|Kukla|木偶
Liquify|Dissolver|Licuar|Fluidité|تسييل|ゆがみ|Пластика|Hóa lỏng|Sıvılaştır|液化
Cloth|Tecido|Tela|Tissu|قماش|布|Ткань|Vải|Kumaş|布料
Track|Rastrear|Seguir|Suivre|تتبع|追跡|Слежение|Theo dõi|İzle|跟踪
Motion tracking|Rastreamento|Seguimiento|Suivi du mouvement|تتبع الحركة|モーション追跡|Отслеживание|Theo dõi chuyển động|Hareket izleme|运动跟踪
Pre-render|Pré-renderizar|Prerrenderizar|Pré-rendu|عرض مسبق|事前書き出し|Предрендер|Kết xuất trước|Ön işleme|预渲染
Go back|Voltar|Volver|Revenir|رجوع|元に戻す|Вернуть|Quay lại|Geri dön|还原
Adjust above|Ajuste acima|Ajuste encima|Réglage au-dessus|ضبط أعلاه|上に調整|Коррекция выше|Điều chỉnh phía trên|Üste ayar|上方调整
New null|Novo nulo|Nuevo nulo|Nouvel objet nul|عنصر فارغ|新規ヌル|Новый нуль|Null mới|Yeni boş nesne|新建空对象
Null|Nulo|Nulo|Objet nul|فارغ|ヌル|Нуль|Null|Boş nesne|空对象
Duplicate|Duplicar|Duplicar|Dupliquer|تكرار|複製|Дублировать|Nhân đôi|Çoğalt|复制一份
Copy|Copiar|Copiar|Copier|نسخ|コピー|Копировать|Sao chép|Kopyala|复制
Forward|Para frente|Adelante|Avancer|للأمام|前面へ|Вперёд|Lên trên|Öne|上移
Backward|Para trás|Atrás|Reculer|للخلف|背面へ|Назад|Xuống dưới|Arkaya|下移
Show|Mostrar|Mostrar|Afficher|إظهار|表示|Показать|Hiện|Göster|显示
Hide|Ocultar|Ocultar|Masquer|إخفاء|非表示|Скрыть|Ẩn|Gizle|隐藏
Lock|Bloquear|Bloquear|Verrouiller|قفل|ロック|Заблокировать|Khóa|Kilitle|锁定
Unlock|Desbloquear|Desbloquear|Déverrouiller|فتح القفل|ロック解除|Разблокировать|Mở khóa|Kilidi aç|解锁
Open|Abrir|Abrir|Ouvrir|فتح|開く|Открыть|Mở|Aç|打开
Replace|Substituir|Reemplazar|Remplacer|استبدال|置き換え|Заменить|Thay thế|Değiştir|替换
Delete|Excluir|Eliminar|Supprimer|حذف|削除|Удалить|Xóa|Sil|删除
Export|Exportar|Exportar|Exporter|تصدير|書き出し|Экспорт|Xuất|Dışa aktar|导出
Export video|Exportar vídeo|Exportar vídeo|Exporter la vidéo|تصدير الفيديو|動画を書き出す|Экспортировать видео|Xuất video|Videoyu dışa aktar|导出视频
Exporting video|Exportando vídeo|Exportando vídeo|Export en cours|جارٍ تصدير الفيديو|書き出し中|Экспорт видео|Đang xuất video|Video dışa aktarılıyor|正在导出视频
Your video is ready|Seu vídeo está pronto|Tu vídeo está listo|Votre vidéo est prête|الفيديو جاهز|動画ができました|Видео готово|Video đã sẵn sàng|Videon hazır|视频已完成
Save or share|Salvar ou compartilhar|Guardar o compartir|Enregistrer ou partager|حفظ أو مشاركة|保存・共有|Сохранить или отправить|Lưu hoặc chia sẻ|Kaydet veya paylaş|保存或分享
Save file|Salvar arquivo|Guardar archivo|Enregistrer|حفظ الملف|ファイルを保存|Сохранить файл|Lưu tệp|Dosyayı kaydet|保存文件
Done|Concluído|Listo|Terminé|تم|完了|Готово|Xong|Bitti|完成
Cancel|Cancelar|Cancelar|Annuler|إلغاء|キャンセル|Отмена|Hủy|İptal|取消
Save|Salvar|Guardar|Enregistrer|حفظ|保存|Сохранить|Lưu|Kaydet|保存
Reset|Redefinir|Restablecer|Réinitialiser|إعادة ضبط|リセット|Сбросить|Đặt lại|Sıfırla|重置
Clear|Limpar|Limpiar|Effacer|مسح|クリア|Очистить|Xóa hết|Temizle|清除
Fit|Ajustar|Encajar|Adapter|ملاءمة|全体表示|Вписать|Vừa khung|Sığdır|适应
Fill|Preencher|Rellenar|Remplir|ملء|塗りつぶし|Заполнить|Lấp đầy|Doldur|填充
Off|Desligado|No|Désactivé|إيقاف|オフ|Выкл.|Tắt|Kapalı|关
On|Ligado|Sí|Activé|تشغيل|オン|Вкл.|Bật|Açık|开
Position X|Posição X|Posición X|Position X|الموضع X|位置 X|Позиция X|Vị trí X|Konum X|位置 X
Position Y|Posição Y|Posición Y|Position Y|الموضع Y|位置 Y|Позиция Y|Vị trí Y|Konum Y|位置 Y
Depth Z|Profundidade Z|Profundidad Z|Profondeur Z|العمق Z|奥行き Z|Глубина Z|Chiều sâu Z|Derinlik Z|深度 Z
Scale %|Escala %|Escala %|Échelle %|الحجم %|拡大率 %|Масштаб %|Tỉ lệ %|Ölçek %|缩放 %
Rotation|Rotação|Rotación|Rotation|الدوران|回転|Поворот|Xoay|Döndürme|旋转
Tilt X|Inclinar X|Inclinar X|Incliner X|إمالة X|傾き X|Наклон X|Nghiêng X|Eğim X|倾斜 X
Turn Y|Girar Y|Girar Y|Tourner Y|لف Y|回転 Y|Разворот Y|Quay Y|Dönüş Y|转动 Y
Anchor X|Âncora X|Ancla X|Ancrage X|المرتكز X|アンカー X|Якорь X|Điểm neo X|Bağlantı X|锚点 X
Anchor Y|Âncora Y|Ancla Y|Ancrage Y|المرتكز Y|アンカー Y|Якорь Y|Điểm neo Y|Bağlantı Y|锚点 Y
Opacity %|Opacidade %|Opacidad %|Opacité %|الشفافية %|不透明度 %|Непрозрачность %|Độ mờ %|Opaklık %|不透明度 %
Volume %|Volume %|Volumen %|Volume %|الصوت %|音量 %|Громкость %|Âm lượng %|Ses %|音量 %
Motion blur|Desfoque de movimento|Desenfoque de movimiento|Flou de mouvement|ضبابية الحركة|モーションブラー|Размытие движения|Mờ chuyển động|Hareket bulanıklığı|运动模糊
3D thickness|Espessura 3D|Grosor 3D|Épaisseur 3D|سماكة ثلاثية الأبعاد|3Dの厚み|Толщина 3D|Độ dày 3D|3B kalınlık|3D 厚度
Reverse|Inverter|Invertir|Inverser|عكس|逆再生|Обратно|Đảo ngược|Ters çevir|倒放
Speed ramp|Rampa de velocidade|Rampa de velocidad|Rampe de vitesse|منحدر السرعة|速度ランプ|Рампа скорости|Biến tốc|Hız rampası|速度渐变
Freeze here|Congelar aqui|Congelar aquí|Figer ici|تجميد هنا|ここで静止|Стоп-кадр|Đóng băng|Burada dondur|在此定格
Speed curve|Curva de velocidade|Curva de velocidad|Courbe de vitesse|منحنى السرعة|速度カーブ|Кривая скорости|Đường cong tốc độ|Hız eğrisi|速度曲线
Pitch|Tom|Tono|Hauteur|طبقة الصوت|ピッチ|Тон|Cao độ|Perde|音高
Reverb|Reverberação|Reverberación|Réverbération|صدى المكان|リバーブ|Реверберация|Vang|Yankı odası|混响
Echo|Eco|Eco|Écho|صدى|エコー|Эхо|Tiếng vọng|Yankı|回声
Bass boost|Reforço de graves|Más graves|Basses|تعزيز الجهير|低音強調|Усиление баса|Tăng âm trầm|Bas güçlendirme|低音增强
Fade in (s)|Entrada (s)|Entrada (s)|Fondu entrant (s)|ظهور (ث)|フェードイン (秒)|Появление (с)|Rõ dần (s)|Açılma (sn)|淡入 (秒)
Fade out (s)|Saída (s)|Salida (s)|Fondu sortant (s)|تلاشٍ (ث)|フェードアウト (秒)|Затухание (с)|Mờ dần (s)|Kapanma (sn)|淡出 (秒)
Sound on|Som ligado|Con sonido|Son activé|الصوت مفعل|音あり|Звук включён|Bật tiếng|Ses açık|开声音
Muted|Sem som|Silenciado|Muet|كتم|ミュート|Без звука|Tắt tiếng|Sessiz|静音
Add effect|Adicionar efeito|Añadir efecto|Ajouter un effet|إضافة تأثير|エフェクトを追加|Добавить эффект|Thêm hiệu ứng|Efekt ekle|添加特效
Favorites|Favoritos|Favoritos|Favoris|المفضلة|お気に入り|Избранное|Yêu thích|Favoriler|收藏
Mine|Meus|Míos|Les miens|الخاصة بي|マイ|Мои|Của tôi|Benim|我的
Blur|Desfoque|Desenfoque|Flou|ضبابية|ぼかし|Размытие|Làm mờ|Bulanıklık|模糊
Glow|Brilho|Resplandor|Lueur|توهج|グロー|Свечение|Phát sáng|Parıltı|发光
Glitch|Falha|Fallo|Glitch|خلل|グリッチ|Глитч|Nhiễu sóng|Bozulma|故障
Distort|Distorção|Distorsión|Distorsion|تشويه|ゆがみ|Искажение|Biến dạng|Bozma|扭曲
Style|Estilo|Estilo|Style|نمط|スタイル|Стиль|Phong cách|Stil|风格
Particles|Partículas|Partículas|Particules|جزيئات|パーティクル|Частицы|Hạt|Parçacıklar|粒子
Transition|Transição|Transición|Transition|انتقال|トランジション|Переход|Chuyển cảnh|Geçiş|转场
Looks|Visuais|Estilos|Ambiances|مظاهر|ルック|Стили|Phong cách màu|Görünümler|风格滤镜
Motion|Movimento|Movimiento|Mouvement|حركة|動き|Движение|Chuyển động|Hareket|运动
Fades|Fades|Fundidos|Fondus|تلاشٍ|フェード|Появления|Mờ dần|Geçişler|淡入淡出
Loops|Loops|Bucles|Boucles|تكرار|ループ|Циклы|Lặp|Döngüler|循环
Overlays|Sobreposições|Superposiciones|Superpositions|تراكبات|オーバーレイ|Наложения|Lớp phủ|Kaplamalar|叠加
Amount|Quantidade|Cantidad|Quantité|المقدار|量|Величина|Mức độ|Miktar|强度
Strength|Força|Fuerza|Intensité|القوة|強さ|Сила|Cường độ|Güç|强度
Size|Tamanho|Tamaño|Taille|الحجم|サイズ|Размер|Kích thước|Boyut|大小
Radius|Raio|Radio|Rayon|نصف القطر|半径|Радиус|Bán kính|Yarıçap|半径
Angle|Ângulo|Ángulo|Angle|الزاوية|角度|Угол|Góc|Açı|角度
Softness|Suavidade|Suavidad|Douceur|النعومة|やわらかさ|Мягкость|Độ mềm|Yumuşaklık|柔和
Brightness|Brilho|Brillo|Luminosité|السطوع|明るさ|Яркость|Độ sáng|Parlaklık|亮度
Contrast|Contraste|Contraste|Contraste|التباين|コントラスト|Контраст|Tương phản|Kontrast|对比度
Saturation|Saturação|Saturación|Saturation|التشبع|彩度|Насыщенность|Bão hòa|Doygunluk|饱和度
Width|Largura|Ancho|Largeur|العرض|幅|Ширина|Chiều rộng|Genişlik|宽度
Height|Altura|Alto|Hauteur|الارتفاع|高さ|Высота|Chiều cao|Yükseklik|高度
Outline|Contorno|Contorno|Contour|حد خارجي|輪郭|Контур|Viền|Dış çizgi|描边
Letter spacing|Espaço entre letras|Espacio entre letras|Interlettrage|تباعد الحروف|文字間隔|Межбуквенный|Giãn chữ|Harf aralığı|字间距
Line height|Altura da linha|Interlineado|Interligne|ارتفاع السطر|行の高さ|Межстрочный|Giãn dòng|Satır aralığı|行高
Left|Esquerda|Izquierda|Gauche|يسار|左|Слева|Trái|Sol|左
Center|Centro|Centro|Centre|وسط|中央|По центру|Giữa|Orta|居中
Right|Direita|Derecha|Droite|يمين|右|Справа|Phải|Sağ|右
Bold|Negrito|Negrita|Gras|عريض|太字|Жирный|Đậm|Kalın|粗体
Italic|Itálico|Cursiva|Italique|مائل|斜体|Курсив|Nghiêng|İtalik|斜体
Animate text|Animar texto|Animar texto|Animer le texte|تحريك النص|テキストアニメ|Анимация текста|Chuyển động chữ|Metni canlandır|文字动画
Coming in|Entrada|Entrada|Entrée|الدخول|登場|Появление|Xuất hiện|Giriş|入场
Going out|Saída|Salida|Sortie|الخروج|退場|Уход|Biến mất|Çıkış|出场
While on screen|Durante|Mientras se ve|À l’écran|أثناء العرض|表示中|На экране|Khi hiển thị|Ekrandayken|停留期间
Letter|Letra|Letra|Lettre|حرف|文字|Буква|Chữ cái|Harf|字母
Word|Palavra|Palabra|Mot|كلمة|単語|Слово|Từ|Kelime|单词
Line|Linha|Línea|Ligne|سطر|行|Строка|Dòng|Satır|行
Look & layout|Aparência e layout|Aspecto y diseño|Apparence et disposition|المظهر والتخطيط|外観とレイアウト|Вид и расположение|Giao diện và bố cục|Görünüm ve düzen|外观与布局
Theme|Tema|Tema|Thème|السمة|テーマ|Тема|Chủ đề|Tema|主题
Layout|Layout|Diseño|Disposition|التخطيط|レイアウト|Расположение|Bố cục|Düzen|布局
Language|Idioma|Idioma|Langue|اللغة|言語|Язык|Ngôn ngữ|Dil|语言
Automatic|Automático|Automático|Automatique|تلقائي|自動|Автоматически|Tự động|Otomatik|自动
Auto|Auto|Auto|Auto|تلقائي|自動|Авто|Tự động|Oto|自动
Preview quality|Qualidade da prévia|Calidad de vista previa|Qualité de l’aperçu|جودة المعاينة|プレビュー画質|Качество просмотра|Chất lượng xem trước|Önizleme kalitesi|预览质量
Full|Total|Completa|Pleine|كاملة|フル|Полное|Đầy đủ|Tam|完整
Half|Metade|Media|Moitié|نصف|1/2|Половина|Một nửa|Yarım|一半
Quarter|Um quarto|Un cuarto|Quart|ربع|1/4|Четверть|Một phần tư|Çeyrek|四分之一
Your own|O seu|El tuyo|Le vôtre|الخاص بك|自分用|Своя|Của bạn|Seninki|自定义
Frame|Quadro|Cuadro|Cadre|الإطار|フレーム|Кадр|Khung hình|Kare|画面
Custom|Personalizado|Personalizado|Personnalisé|مخصص|カスタム|Свой|Tùy chỉnh|Özel|自定义
Custom size|Tamanho personalizado|Tamaño personalizado|Taille personnalisée|حجم مخصص|カスタムサイズ|Свой размер|Kích thước tùy chỉnh|Özel boyut|自定义尺寸
Frames per second|Quadros por segundo|Fotogramas por segundo|Images par seconde|إطارات في الثانية|フレームレート|Кадров в секунду|Khung hình/giây|Saniyedeki kare|每秒帧数
Background|Fundo|Fondo|Arrière-plan|الخلفية|背景|Фон|Nền|Arka plan|背景
Quality|Qualidade|Calidad|Qualité|الجودة|画質|Качество|Chất lượng|Kalite|质量
Small file|Arquivo pequeno|Archivo pequeño|Petit fichier|ملف صغير|小さめ|Маленький файл|Tệp nhỏ|Küçük dosya|小文件
Good|Boa|Buena|Bonne|جيدة|標準|Хорошее|Tốt|İyi|良好
Best|Melhor|Máxima|Maximale|الأفضل|最高|Лучшее|Tốt nhất|En iyi|最佳
New project|Novo projeto|Nuevo proyecto|Nouveau projet|مشروع جديد|新規プロジェクト|Новый проект|Dự án mới|Yeni proje|新建项目
Your projects|Seus projetos|Tus proyectos|Vos projets|مشاريعك|プロジェクト一覧|Ваши проекты|Dự án của bạn|Projelerin|我的项目
Open backup|Abrir backup|Abrir copia|Ouvrir une sauvegarde|فتح نسخة احتياطية|バックアップを開く|Открыть копию|Mở bản sao lưu|Yedeği aç|打开备份
Save backup file|Salvar backup|Guardar copia|Enregistrer une sauvegarde|حفظ نسخة احتياطية|バックアップを保存|Сохранить копию|Lưu bản sao lưu|Yedek kaydet|保存备份
Search projects|Buscar projetos|Buscar proyectos|Rechercher un projet|بحث في المشاريع|プロジェクトを検索|Поиск проектов|Tìm dự án|Projelerde ara|搜索项目
Pick a size above to start. Everything stays on this device.|Escolha um tamanho acima para começar. Tudo fica neste aparelho.|Elige un tamaño arriba para empezar. Todo se queda en este dispositivo.|Choisissez une taille ci-dessus. Tout reste sur cet appareil.|اختر حجمًا من الأعلى للبدء. كل شيء يبقى على هذا الجهاز.|上のサイズを選んで開始。データはすべてこの端末に残ります。|Выберите размер выше. Всё остаётся на этом устройстве.|Chọn kích thước ở trên để bắt đầu. Mọi thứ đều ở trên thiết bị này.|Başlamak için yukarıdan bir boyut seç. Her şey bu cihazda kalır.|在上方选择尺寸开始。所有内容都保留在本设备上。
Trash|Lixeira|Papelera|Corbeille|المهملات|ゴミ箱|Корзина|Thùng rác|Çöp kutusu|回收站
Restore|Restaurar|Restaurar|Restaurer|استعادة|復元|Восстановить|Khôi phục|Geri yükle|恢复
Rename|Renomear|Cambiar nombre|Renommer|إعادة تسمية|名前を変更|Переименовать|Đổi tên|Yeniden adlandır|重命名
Remove background|Remover fundo|Quitar fondo|Supprimer le fond|إزالة الخلفية|背景を削除|Убрать фон|Xóa nền|Arka planı kaldır|去除背景
Upscale 4×|Ampliar 4×|Ampliar 4×|Agrandir 4×|تكبير 4×|4倍に高画質化|Увеличить 4×|Nâng nét 4×|4× büyüt|放大 4 倍
Colorize|Colorir|Colorear|Coloriser|تلوين|カラー化|Раскрасить|Tô màu|Renklendir|上色
Colorize video|Colorir vídeo|Colorear vídeo|Coloriser la vidéo|تلوين الفيديو|動画をカラー化|Раскрасить видео|Tô màu video|Videoyu renklendir|视频上色
Moving areas|Áreas em movimento|Zonas en movimiento|Zones en mouvement|المناطق المتحركة|動く部分|Движущиеся области|Vùng chuyển động|Hareketli alanlar|移动区域
Auto captions|Legendas automáticas|Subtítulos automáticos|Sous-titres auto|ترجمة تلقائية|自動字幕|Автосубтитры|Phụ đề tự động|Otomatik altyazı|自动字幕
Write captions|Escrever legendas|Escribir subtítulos|Créer les sous-titres|إنشاء الترجمة|字幕を作成|Создать субтитры|Tạo phụ đề|Altyazı yaz|生成字幕
Cut silences|Cortar silêncios|Cortar silencios|Couper les silences|قص الصمت|無音をカット|Вырезать паузы|Cắt khoảng lặng|Sessizlikleri kes|剪掉静音
Keep only these|Manter só estes|Dejar solo estos|Garder seulement|الاحتفاظ بهذه فقط|これだけ残す|Оставить только это|Chỉ giữ những phần này|Yalnızca bunları tut|只保留这些
Hide these|Ocultar estes|Ocultar estos|Masquer|إخفاء هذه|これを隠す|Скрыть это|Ẩn những phần này|Bunları gizle|隐藏这些
Copy to new layer|Copiar para nova camada|Copiar a capa nueva|Copier sur un calque|نسخ إلى طبقة جديدة|新規レイヤーへ|На новый слой|Chép sang lớp mới|Yeni katmana kopyala|复制到新图层
Separate every part|Separar todas as partes|Separar cada parte|Séparer chaque partie|فصل كل جزء|全パーツを分ける|Разделить все части|Tách mọi phần|Her parçayı ayır|分离每个部位
Send|Enviar|Enviar|Envoyer|إرسال|送信|Отправить|Gửi|Gönder|发送
No watermark.|Sem marca d’água.|Sin marca de agua.|Sans filigrane.|بدون علامة مائية.|透かしなし。|Без водяного знака.|Không có hình mờ.|Filigran yok.|无水印。`;
const words = new Map(TABLE.split('\n').map(r => { const [en, ...rest] = r.split('|'); return [en, rest]; }));
let at = -1; // which column of the table is in use, -1 for English
export function setLang(code) {
  const want = (code || globalThis.navigator?.language || 'en').slice(0, 2).toLowerCase(), i = LANGS.findIndex(l => l[0] === want);
  at = i - 1; if (at < 0) at = -1;
  const root = globalThis.document?.documentElement; if (!root) return;
  root.lang = at < 0 ? 'en' : want;
  for (const id of ['home', 'panel', 'dialog', 'toast']) { const e = document.getElementById(id); if (e) e.dir = want === 'ar' ? 'rtl' : 'ltr'; }
}
export function tr(s) {
  if (at < 0 || typeof s !== 'string') return s;
  const w = words.get(s);
  if (w) return w[at];
  const m = s.match(/^(.*?\S)( \(?\d[\d/×.)]*)$/), x = m && words.get(m[1]); // "Masks 2/8", "Trash (3)"
  return x ? x[at] + m[2] : s;
}
export const table = words;

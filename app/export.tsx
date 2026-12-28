import { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Share,
} from "react-native";
import { ConfirmDateTimePicker } from "@/components/ConfirmDateTimePicker";
import * as Clipboard from "expo-clipboard";
import * as Sharing from "expo-sharing";
import { captureRef } from "react-native-view-shot";
import { useExportData, ExportData } from "@/hooks/useExportData";
import { Icon } from "@/components/Icon";
import { ExportChart } from "@/components/export/ExportChart";
import { formatExportSummary, formatDetailItem } from "@/utils/exportFormat";

type ExportFormat = "chart" | "text";

interface DatePreset {
  label: string;
  getRange: () => { start: Date; end: Date };
}

const DATE_PRESETS: DatePreset[] = [
  {
    label: "今日",
    getRange: () => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      return { start: today, end: today };
    },
  },
  {
    label: "7 天",
    getRange: () => {
      const end = new Date();
      end.setHours(0, 0, 0, 0);
      const start = new Date(end);
      start.setDate(start.getDate() - 6);
      return { start, end };
    },
  },
  {
    label: "30 天",
    getRange: () => {
      const end = new Date();
      end.setHours(0, 0, 0, 0);
      const start = new Date(end);
      start.setDate(start.getDate() - 29);
      return { start, end };
    },
  },
  {
    label: "本月",
    getRange: () => {
      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const end = new Date();
      end.setHours(0, 0, 0, 0);
      return { start, end };
    },
  },
  {
    label: "上個月",
    getRange: () => {
      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      return { start, end };
    },
  },
];

export default function ExportScreen() {
  const { fetchExportData, loading } = useExportData();
  const chartRef = useRef<View>(null);

  // 日期選擇狀態
  const [selectedPreset, setSelectedPreset] = useState<number>(0);
  const [startDate, setStartDate] = useState<Date>(() => DATE_PRESETS[0].getRange().start);
  const [endDate, setEndDate] = useState<Date>(() => DATE_PRESETS[0].getRange().end);
  const [showStartPicker, setShowStartPicker] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);

  // 格式選擇
  const [format, setFormat] = useState<ExportFormat>("chart");

  // 資料
  const [exportData, setExportData] = useState<ExportData | null>(null);
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);

  // 當日期變更時重新載入資料
  useEffect(() => {
    const loadData = async () => {
      const data = await fetchExportData(startDate, endDate);
      setExportData(data);
    };
    loadData();
  }, [fetchExportData, startDate, endDate]);

  // 「已複製」提示 2 秒後自動還原
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const handlePresetSelect = (index: number) => {
    setSelectedPreset(index);
    const { start, end } = DATE_PRESETS[index].getRange();
    setStartDate(start);
    setEndDate(end);
  };

  const handleStartDateConfirm = (date: Date) => {
    setShowStartPicker(false);
    setStartDate(date);
    setSelectedPreset(-1);
    if (date > endDate) {
      setEndDate(date);
    }
  };

  const handleEndDateConfirm = (date: Date) => {
    setShowEndPicker(false);
    setEndDate(date);
    setSelectedPreset(-1);
    if (date < startDate) {
      setStartDate(date);
    }
  };

  const formatDateDisplay = (date: Date) => {
    return date.toLocaleDateString("zh-TW", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
  };

  const handleShare = async () => {
    if (!exportData) return;

    try {
      setSharing(true);

      if (format === "chart") {
        if (chartRef.current) {
          const uri = await captureRef(chartRef.current, {
            format: "png",
            quality: 1,
            result: "tmpfile",
          });

          const isAvailable = await Sharing.isAvailableAsync();
          if (isAvailable) {
            await Sharing.shareAsync(uri);
          } else {
            Alert.alert("無法分享", "此裝置不支援分享功能");
          }
        }
      } else {
        // 文字分享
        const text = generateExportText(exportData);
        await Share.share({
          message: text,
          title: "訓練紀錄",
        });
      }
    } catch (error) {
      console.error("Share error:", error);
      Alert.alert("分享失敗", "請稍後再試");
    } finally {
      setSharing(false);
    }
  };

  // 複製文字（不受匯出格式影響，一律複製文字版）
  const handleCopy = async () => {
    if (!exportData) return;

    try {
      await Clipboard.setStringAsync(generateExportText(exportData));
      setCopied(true);
    } catch (error) {
      console.error("Copy error:", error);
      Alert.alert("複製失敗", "請稍後再試");
    }
  };

  // 產生匯出文字
  const generateExportText = (data: ExportData): string => {
    const { stats, dailyDetails } = data;
    const formatDate = (dateStr: string) => dateStr.replace(/-/g, "/");

    const lines: string[] = [
      "📋 訓練紀錄",
      `${formatDate(stats.startDate)} ~ ${formatDate(stats.endDate)}`,
      formatExportSummary(stats),
      "",
    ];

    for (const day of dailyDetails) {
      lines.push("────────────────────");
      lines.push(`📅 ${formatDate(day.date)}（${day.dayOfWeek}）`);
      lines.push("────────────────────");

      for (const item of day.items) {
        lines.push(`• ${formatDetailItem(item)}`);

        if (item.notes) {
          lines.push(`  └ ${item.notes}`);
        }
      }

      lines.push("");
    }

    return lines.join("\n");
  };

  // 載入中時 exportData 仍是前一個時段的資料，避免複製到舊內容
  const canCopy = exportData !== null && !loading;

  return (
    <View className="flex-1 bg-gray-50">
      <ScrollView className="flex-1">
        <View className="p-4">
          {/* 日期選擇區 */}
          <View className="bg-white rounded-xl p-4 mb-4">
            <Text className="text-gray-700 font-medium mb-3">選擇時段</Text>

            {/* 快捷選項 */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-4">
              <View className="flex-row gap-2">
                {DATE_PRESETS.map((preset, index) => (
                  <TouchableOpacity
                    key={preset.label}
                    className={`px-4 py-2 rounded-full ${
                      selectedPreset === index ? "bg-primary-500" : "bg-gray-100"
                    }`}
                    onPress={() => handlePresetSelect(index)}
                  >
                    <Text
                      className={
                        selectedPreset === index ? "text-white font-medium" : "text-gray-600"
                      }
                    >
                      {preset.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            {/* 自訂日期 */}
            <View className="flex-row gap-3">
              <TouchableOpacity
                className="flex-1 flex-row items-center justify-between bg-gray-50 rounded-lg px-4 py-3"
                onPress={() => setShowStartPicker(true)}
              >
                <Text className="text-gray-500 text-sm">起始</Text>
                <Text className="text-gray-700">{formatDateDisplay(startDate)}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                className="flex-1 flex-row items-center justify-between bg-gray-50 rounded-lg px-4 py-3"
                onPress={() => setShowEndPicker(true)}
              >
                <Text className="text-gray-500 text-sm">結束</Text>
                <Text className="text-gray-700">{formatDateDisplay(endDate)}</Text>
              </TouchableOpacity>
            </View>

            {/* 日期選擇器 */}
            <ConfirmDateTimePicker
              visible={showStartPicker}
              value={startDate}
              mode="date"
              title="起始日期"
              maximumDate={new Date()}
              onConfirm={handleStartDateConfirm}
              onCancel={() => setShowStartPicker(false)}
            />
            <ConfirmDateTimePicker
              visible={showEndPicker}
              value={endDate}
              mode="date"
              title="結束日期"
              maximumDate={new Date()}
              onConfirm={handleEndDateConfirm}
              onCancel={() => setShowEndPicker(false)}
            />
          </View>

          {/* 格式選擇區 */}
          <View className="bg-white rounded-xl p-4 mb-4">
            <Text className="text-gray-700 font-medium mb-3">匯出格式</Text>

            <View className="flex-row gap-3">
              <TouchableOpacity
                className={`flex-1 flex-row items-center justify-center py-3 rounded-lg border-2 ${
                  format === "chart"
                    ? "border-primary-500 bg-primary-50"
                    : "border-gray-200 bg-white"
                }`}
                onPress={() => setFormat("chart")}
              >
                <Icon name="chart" size={20} color={format === "chart" ? "#3b82f6" : "#9ca3af"} />
                <Text
                  className={`ml-2 font-medium ${
                    format === "chart" ? "text-primary-600" : "text-gray-500"
                  }`}
                >
                  圖表
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                className={`flex-1 flex-row items-center justify-center py-3 rounded-lg border-2 ${
                  format === "text"
                    ? "border-primary-500 bg-primary-50"
                    : "border-gray-200 bg-white"
                }`}
                onPress={() => setFormat("text")}
              >
                <Icon
                  name="file-text"
                  size={20}
                  color={format === "text" ? "#3b82f6" : "#9ca3af"}
                />
                <Text
                  className={`ml-2 font-medium ${
                    format === "text" ? "text-primary-600" : "text-gray-500"
                  }`}
                >
                  文字
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* 預覽區 */}
          <View className="mb-4">
            <Text className="text-gray-700 font-medium mb-3">預覽</Text>

            {loading ? (
              <View className="bg-white rounded-xl p-8 items-center">
                <ActivityIndicator size="large" color="#3b82f6" />
                <Text className="text-gray-500 mt-2">載入中...</Text>
              </View>
            ) : exportData ? (
              format === "chart" ? (
                <ExportChart ref={chartRef} stats={exportData.stats} />
              ) : (
                <ScrollView className="bg-white rounded-xl max-h-96">
                  <View className="p-4">
                    <Text className="text-lg font-bold text-gray-800">訓練紀錄</Text>
                    <Text className="text-gray-500 text-sm">
                      {exportData.stats.startDate.replace(/-/g, "/")} ~{" "}
                      {exportData.stats.endDate.replace(/-/g, "/")}
                    </Text>
                    <Text className="text-gray-600 text-sm mt-1 mb-3">
                      {formatExportSummary(exportData.stats)}
                    </Text>
                    {exportData.dailyDetails.map((day) => (
                      <View key={day.date} className="mb-4">
                        <View className="border-t border-gray-200 pt-3 mb-2">
                          <Text className="text-gray-700 font-medium">
                            {day.date.replace(/-/g, "/")}（{day.dayOfWeek}）
                          </Text>
                        </View>
                        {day.items.map((item, index) => (
                          <View key={`${day.date}-${index}`} className="ml-2 mb-1">
                            <Text className="text-gray-600">• {formatDetailItem(item)}</Text>
                            {item.notes && (
                              <Text className="text-gray-400 text-xs ml-3">└ {item.notes}</Text>
                            )}
                          </View>
                        ))}
                      </View>
                    ))}
                  </View>
                </ScrollView>
              )
            ) : (
              <View className="bg-white rounded-xl p-8 items-center">
                <Text className="text-gray-500">無法載入資料</Text>
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      {/* 複製與分享按鈕 */}
      <View className="flex-row gap-3 p-4 bg-white border-t border-gray-200">
        <TouchableOpacity
          className={`flex-1 py-4 rounded-xl items-center border-2 ${
            canCopy ? "border-primary-500 bg-white" : "border-gray-200 bg-gray-50"
          }`}
          onPress={handleCopy}
          disabled={!canCopy}
        >
          <View className="flex-row items-center">
            <Icon
              name={copied ? "check" : "copy"}
              size={20}
              color={canCopy ? "#3b82f6" : "#9ca3af"}
            />
            <Text
              className={`font-bold text-lg ml-2 ${canCopy ? "text-primary-600" : "text-gray-400"}`}
            >
              {copied ? "已複製" : "複製文字"}
            </Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          className={`flex-1 py-4 rounded-xl items-center ${
            exportData && !sharing ? "bg-primary-500" : "bg-gray-300"
          }`}
          onPress={handleShare}
          disabled={!exportData || sharing}
        >
          {sharing ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <View className="flex-row items-center">
              <Icon name="share" size={20} color="#fff" />
              <Text className="text-white font-bold text-lg ml-2">分享</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

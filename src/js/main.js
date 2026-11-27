    // ==========================================
    // 1. REAL-TIME CLOCK, DATE & TIMEZONE
    // ==========================================
    function updateDateTime() {
      const now = new Date();

      // Format Jam & Menit (24 jam: HH:MM)
      const hours = String(now.getHours()).padStart(2, '0');
      const minutes = String(now.getMinutes()).padStart(2, '0');
      document.getElementById('clock-time').textContent = `${hours}:${minutes}`;

      // Format Tanggal (Contoh: Sunday, Nov 22)
      const dateOptions = { weekday: 'long', month: 'short', day: 'numeric' };
      const formattedDate = now.toLocaleDateString('en-US', dateOptions);
      document.getElementById('date-text').textContent = formattedDate;

      // Deteksi Zona Waktu Indonesia (WIB / WITA / WIT) atau fallback browser
      const offsetMinutes = -now.getTimezoneOffset();
      let tzLabel = '';
      if (offsetMinutes === 420) tzLabel = 'WIB';       // UTC+7
      else if (offsetMinutes === 480) tzLabel = 'WITA'; // UTC+8
      else if (offsetMinutes === 540) tzLabel = 'WIT';  // UTC+9
      else {
        tzLabel = Intl.DateTimeFormat('en-US', { timeZoneName: 'short' })
          .formatToParts(now)
          .find(part => part.type === 'timeZoneName')?.value || 'LOCAL';
      }
      document.getElementById('timezone-text').textContent = tzLabel;
    }

    // Jalankan langsung saat halaman dimuat, lalu perbarui tiap detik
    updateDateTime();
    setInterval(updateDateTime, 1000);


    // ==========================================
    // 2. REAL-TIME LOCATION (GPS + REVERSE GEOCODING)
    // ==========================================
    let isUpdatingLocation = false;

    function formatKecamatanProvinsi(cityName, regionName) {
      const cleanCity = (cityName || '').trim();
      const cleanRegion = (regionName || '').trim();

      if (!cleanCity && !cleanRegion) return 'Lokasi Tidak Diketahui';
      if (!cleanRegion || cleanCity.toLowerCase() === cleanRegion.toLowerCase()) {
        return cleanCity || cleanRegion;
      }
      return `${cleanCity}, ${cleanRegion}`;
    }

    function extractLocationName(data) {
      // Prioritaskan locality / city untuk kecamatan/kota di BigDataCloud
      const rawCity =
        data.locality ||
        data.city ||
        data.localityInfo?.administrative?.find((item) => item?.name && item.order >= 5 && item.order <= 6)?.name ||
        'Lokasi Tidak Diketahui';

      const region = data.principalSubdivision || 'Jawa Barat';
      const fullLocation = formatKecamatanProvinsi(rawCity, region);

      return { city: rawCity, fullLocation };
    }

    function getRealtimeLocation(forceRefresh = false) {
      const locationEl = document.getElementById('location-text');
      const refreshBtn = document.getElementById('refresh-location-btn');
      const refreshIcon = refreshBtn?.querySelector('i');

      if (!locationEl) return;

      if (!('geolocation' in navigator)) {
        locationEl.textContent = 'Geolocation tidak didukung';
        return;
      }

      if (isUpdatingLocation) return;
      isUpdatingLocation = true;

      if (forceRefresh) {
        locationEl.textContent = 'Memperbarui lokasi...';
      }
      if (refreshBtn) {
        refreshBtn.disabled = true;
        refreshBtn.classList.add('opacity-60', 'cursor-not-allowed');
      }
      if (refreshIcon) {
        refreshIcon.classList.add('animate-spin');
      }

      const finishState = () => {
        isUpdatingLocation = false;
        if (refreshBtn) {
          refreshBtn.disabled = false;
          refreshBtn.classList.remove('opacity-60', 'cursor-not-allowed');
        }
        if (refreshIcon) {
          refreshIcon.classList.remove('animate-spin');
        }
      };

      navigator.geolocation.getCurrentPosition(
        async (position) => {
          const { latitude, longitude, accuracy } = position.coords;

          try {
            const url =
              `https://api.bigdatacloud.net/data/reverse-geocode-client` +
              `?latitude=${latitude}&longitude=${longitude}&localityLanguage=id&_t=${Date.now()}`;

            const response = await fetch(url, { cache: 'no-store' });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);

            const data = await response.json();
            const { city, fullLocation } = extractLocationName(data);

            locationEl.textContent = fullLocation;
            locationEl.title = `Koordinat: ${latitude.toFixed(5)}, ${longitude.toFixed(5)} (±${Math.round(accuracy)}m)`;
            document.title = `Weather – ${city}`;
          } catch (error) {
            console.error('Gagal mengambil nama wilayah:', error);
            locationEl.textContent = `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
          } finally {
            finishState();
          }
        },
        (error) => {
          console.warn('Akses lokasi ditolak/gagal:', error.code, error.message);

          if (error.code === error.PERMISSION_DENIED) {
            locationEl.textContent = 'Izin lokasi diblokir browser';
          } else if (!forceRefresh) {
            locationEl.textContent = 'Soreang, Jawa Barat';
          } else {
            locationEl.textContent = 'Gagal memperbarui lokasi';
          }
          finishState();
        },
        {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 0
        }
      );
    }

    document.addEventListener('DOMContentLoaded', () => {
      const refreshBtn = document.getElementById('refresh-location-btn');
      if (refreshBtn) {
        refreshBtn.addEventListener('click', () => {
          getRealtimeLocation(true);
        });
      }

      getRealtimeLocation(false); 
    });


    // ==========================================
    // 3. DATA SENSOR ESP8266 + DHT22
    // ==========================================
    const ESP8266_ENDPOINT = 'http://192.168.100.217/sensor';
    let isFetching = false;

    async function fetchSensorData() {
      if (isFetching) return;
      isFetching = true;

      try {
        const response = await fetch(ESP8266_ENDPOINT, {
          cache: 'no-store',
          signal: AbortSignal.timeout(1500)
        });
        if (!response.ok) throw new Error('HTTP error ' + response.status);

        // Ekspektasi format JSON dari ESP8266: {"temperature": 24.5, "humidity": 78.2, "alarm": false}
        const data = await response.json();

        const hasTemp = typeof data.temperature === 'number' && !Number.isNaN(data.temperature);
        const hasHumidity = typeof data.humidity === 'number' && !Number.isNaN(data.humidity);

        if (hasTemp) {
          document.getElementById('temp-value').textContent = Math.round(data.temperature);
        }
        if (hasHumidity) {
          document.getElementById('humidity-value').textContent = Math.round(data.humidity);
        }

        // Kirim data terbaru dari perangkat IoT ke Chart.js
        if (hasTemp || hasHumidity) {
          pushChartData(
            hasTemp ? Number(data.temperature.toFixed(1)) : null,
            hasHumidity ? Number(data.humidity.toFixed(1)) : null
          );
        }
      } catch (error) {
        console.warn('Menunggu koneksi ESP8266:', error.message);
      } finally {
        isFetching = false;
      }
    }

    fetchSensorData();
    setInterval(fetchSensorData, 2000);

    // ==========================================
    // 4. CHART
    // ==========================================
    const MAX_POINTS = 10; // Jumlah titik data maksimum yang ditampilkan di grafik
    const ctx = document.getElementById('sensorChart').getContext('2d');

    // Gradient halus agar menyatu dengan latar gelap #0a0f1d
    const tempGradient = ctx.createLinearGradient(0, 0, 0, 180);
    tempGradient.addColorStop(0, 'rgba(56, 189, 248, 0.28)'); // sky-400
    tempGradient.addColorStop(1, 'rgba(56, 189, 248, 0.0)');

    const humGradient = ctx.createLinearGradient(0, 0, 0, 180);
    humGradient.addColorStop(0, 'rgba(251, 191, 36, 0.22)'); // amber-400
    humGradient.addColorStop(1, 'rgba(251, 191, 36, 0.0)');

    const sensorChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: [],
        datasets: [
          {
            label: 'Temperature (°C)',
            data: [],
            borderColor: '#38bdf8',
            backgroundColor: tempGradient,
            borderWidth: 2  ,
            tension: 0.35,
            fill: true,
            spanGaps: true,
            pointRadius: 2,
            pointHoverRadius: 5,
            pointBackgroundColor: '#38bdf8'
          },
          {
            label: 'Humidity (%)',
            data: [],
            borderColor: '#fbbf24',
            backgroundColor: humGradient,
            borderWidth: 2,
            tension: 0.35,
            fill: true,
            spanGaps: true,
            pointRadius: 2,
            pointHoverRadius: 5,
            pointBackgroundColor: '#fbbf24'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 250 },
        interaction: {
          mode: 'index',
          intersect: false
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: 'rgba(10, 15, 29, 0.95)',
            titleColor: 'rgba(255, 255, 255, 0.8)',
            bodyColor: '#ffffff',
            borderColor: 'rgba(255, 255, 255, 0.12)',
            borderWidth: 1,
            padding: 10
          }
        },
        scales: {
          x: {
            grid: { color: 'rgba(255, 255, 255, 0.05)' },
            ticks: {
              color: 'rgba(255, 255, 255, 0.45)',
              font: { size: 10 },
              maxTicksLimit: 5
            }
          },
          y: {
            grid: { color: 'rgba(255, 255, 255, 0.06)' },
            ticks: {
              color: 'rgba(255, 255, 255, 0.45)',
              font: { size: 10 }
            }
          }
        }
      }
    });

    function pushChartData(temp, humidity) {
      const timeLabel = new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });

      sensorChart.data.labels.push(timeLabel);
      sensorChart.data.datasets[0].data.push(temp);
      sensorChart.data.datasets[1].data.push(humidity);

      if (sensorChart.data.labels.length > MAX_POINTS) {
        sensorChart.data.labels.shift();
        sensorChart.data.datasets[0].data.shift();
        sensorChart.data.datasets[1].data.shift();
      }

      sensorChart.update('none');
    }